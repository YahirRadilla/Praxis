import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import {
  ApiError,
  getErrorMessage,
  getHealth,
  getClassGroupRequest,
  getProjectRequest,
  listFeedRequest,
  listTeamRequest,
  loginRequest,
  searchClassGroupsRequest,
} from "./api";

describe("getErrorMessage", () => {
  it("prefers the first Zod issue's message over the generic ApiError message", () => {
    const error = new ApiError("Datos inválidos", 400, [
      { path: "email", message: "El correo no es válido" },
      { path: "password", message: "La contraseña es muy corta" },
    ]);

    expect(getErrorMessage(error, "Fallback")).toBe("El correo no es válido");
  });

  it("falls back to the ApiError's own message when there are no issues", () => {
    const error = new ApiError("Credenciales incorrectas", 401);

    expect(getErrorMessage(error, "Fallback")).toBe("Credenciales incorrectas");
  });

  it("falls back to the ApiError's own message when issues is an empty array", () => {
    const error = new ApiError("Credenciales incorrectas", 401, []);

    expect(getErrorMessage(error, "Fallback")).toBe("Credenciales incorrectas");
  });

  it("uses the provided fallback for a plain network/unknown error", () => {
    expect(getErrorMessage(new TypeError("Failed to fetch"), "No se pudo conectar.")).toBe(
      "No se pudo conectar.",
    );
    expect(getErrorMessage("algo raro", "No se pudo conectar.")).toBe("No se pudo conectar.");
    expect(getErrorMessage(null, "No se pudo conectar.")).toBe("No se pudo conectar.");
  });
});

describe("request() error parsing (via a real request-backed call)", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    globalThis.fetch = vi.fn();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("throws an ApiError carrying the backend's status, message, and issues on a non-OK response", async () => {
    vi.mocked(globalThis.fetch).mockResolvedValue({
      ok: false,
      status: 422,
      json: async () => ({
        message: "Validación fallida",
        issues: [{ path: "name", message: "El nombre es obligatorio" }],
      }),
    } as Response);

    await expect(loginRequest({ email: "a@b.com", password: "x" })).rejects.toMatchObject({
      name: "ApiError",
      status: 422,
      message: "Validación fallida",
      issues: [{ path: "name", message: "El nombre es obligatorio" }],
    });
  });

  it("falls back to a generic message when the error body isn't JSON", async () => {
    vi.mocked(globalThis.fetch).mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => {
        throw new Error("not json");
      },
    } as unknown as Response);

    await expect(loginRequest({ email: "a@b.com", password: "x" })).rejects.toMatchObject({
      status: 500,
      message: "La API respondió 500",
    });
  });

  it("getHealth throws a plain Error (not ApiError) on a non-OK response", async () => {
    vi.mocked(globalThis.fetch).mockResolvedValue({ ok: false, status: 503 } as Response);

    await expect(getHealth()).rejects.toThrow("API respondió 503");
  });
});

describe("detail requests with an anonymous offline copy", () => {
  const originalFetch = globalThis.fetch;
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

  beforeEach(() => {
    globalThis.fetch = vi.fn();
    // Each test uses its own project id, so the 5-minute refresh throttle never leaks between tests.
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("without a session asks once, through the public cache", async () => {
    vi.mocked(globalThis.fetch).mockImplementation(async () => json({ id: 101, visibility: "PUBLIC" }));

    await expect(getProjectRequest(101)).resolves.toMatchObject({ id: 101 });
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it("with a session asks with the token and refreshes the anonymous copy on the side", async () => {
    vi.mocked(globalThis.fetch).mockImplementation(async () => json({ id: 102, visibility: "PUBLIC", viewer: {} }));

    const project = await getProjectRequest(102, "tok");
    await vi.waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(2));

    expect(project).not.toHaveProperty("offlineCopy");
    const headers = vi.mocked(globalThis.fetch).mock.calls.map(([input, init]) => {
      const request = input instanceof Request ? input : new Request(input as string, init);
      return request.headers.get("Authorization");
    });
    expect(headers).toContain("Bearer tok");
    expect(headers).toContain(null);
  });

  it("does not ask anonymously for a private project", async () => {
    vi.mocked(globalThis.fetch).mockImplementation(async () => json({ id: 103, visibility: "PRIVATE", viewer: {} }));

    await getProjectRequest(103, "tok");

    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it("does not repeat the anonymous refresh within five minutes", async () => {
    vi.mocked(globalThis.fetch).mockImplementation(async () => json({ id: 104, visibility: "PUBLIC" }));

    await getProjectRequest(104, "tok");
    await vi.waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(2));
    await getProjectRequest(104, "tok");

    expect(globalThis.fetch).toHaveBeenCalledTimes(3);
  });

  it("serves the saved anonymous copy, marked offlineCopy, when the connection fails", async () => {
    const stored = new Response(JSON.stringify({ id: 105, visibility: "PUBLIC" }), {
      headers: { "X-Praxis-Cached-At": String(Date.now()) },
    });
    vi.stubGlobal("caches", {
      open: vi.fn().mockResolvedValue({ match: vi.fn().mockResolvedValue(stored), put: vi.fn() }),
    });
    vi.mocked(globalThis.fetch).mockRejectedValue(new TypeError("Failed to fetch"));

    await expect(getProjectRequest(105, "tok")).resolves.toMatchObject({ id: 105, offlineCopy: true });
    vi.unstubAllGlobals();
  });

  it("returns lists as they are, with no marker, from the saved copy", async () => {
    const stored = new Response(JSON.stringify([{ id: 1 }]), {
      headers: { "X-Praxis-Cached-At": String(Date.now()) },
    });
    vi.stubGlobal("caches", {
      open: vi.fn().mockResolvedValue({ match: vi.fn().mockResolvedValue(stored), put: vi.fn() }),
    });
    vi.mocked(globalThis.fetch).mockRejectedValue(new TypeError("Failed to fetch"));

    await expect(listTeamRequest(106, "tok")).resolves.toEqual([{ id: 1 }]);
    vi.unstubAllGlobals();
  });

  it("raises the original network error when there is no saved copy", async () => {
    vi.stubGlobal("caches", {
      open: vi.fn().mockResolvedValue({ match: vi.fn().mockResolvedValue(undefined), put: vi.fn() }),
    });
    vi.mocked(globalThis.fetch).mockRejectedValue(new TypeError("Failed to fetch"));

    await expect(getProjectRequest(107, "tok")).rejects.toThrow("Failed to fetch");
    vi.unstubAllGlobals();
  });

  it("does not fall back to a copy when the server answers with an error", async () => {
    vi.mocked(globalThis.fetch).mockImplementation(async () => json({ message: "No encontrado" }, 404));

    await expect(getProjectRequest(108, "tok")).rejects.toMatchObject({ status: 404 });
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });
});

describe("class groups offline", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    globalThis.fetch = vi.fn();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.unstubAllGlobals();
  });

  it("serves the saved public copy of a group, marked offlineCopy, when the connection fails", async () => {
    const stored = new Response(JSON.stringify({ id: 201, name: "Grupo" }), {
      headers: { "X-Praxis-Cached-At": String(Date.now()) },
    });
    vi.stubGlobal("caches", {
      open: vi.fn().mockResolvedValue({ match: vi.fn().mockResolvedValue(stored), put: vi.fn() }),
    });
    vi.mocked(globalThis.fetch).mockRejectedValue(new TypeError("Failed to fetch"));

    await expect(getClassGroupRequest(201, "tok")).resolves.toMatchObject({ id: 201, offlineCopy: true });
  });

  it("asks for the group list without the token, so it can use the public cache", async () => {
    vi.mocked(globalThis.fetch).mockImplementation(async () => new Response("[]", { status: 200 }));

    await searchClassGroupsRequest("algebra", "tok");

    const [input, init] = vi.mocked(globalThis.fetch).mock.calls[0];
    const request = input instanceof Request ? input : new Request(input as string, init);
    expect(request.headers.get("Authorization")).toBeNull();
  });
});

describe("feed with an anonymous offline copy", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    globalThis.fetch = vi.fn();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.unstubAllGlobals();
  });

  it("returns the posts with offlineCopy false when the signed-in request works", async () => {
    vi.mocked(globalThis.fetch).mockImplementation(async () => new Response("[{\"id\":1}]", { status: 200 }));

    await expect(listFeedRequest({ categoryId: 301 }, "tok")).resolves.toEqual({
      updates: [{ id: 1 }],
      offlineCopy: false,
    });
  });

  it("returns the saved public feed, flagged as a copy, when the connection fails", async () => {
    const stored = new Response("[{\"id\":2}]", {
      headers: { "X-Praxis-Cached-At": String(Date.now()) },
    });
    const match = vi.fn().mockResolvedValue(stored);
    vi.stubGlobal("caches", { open: vi.fn().mockResolvedValue({ match, put: vi.fn() }) });
    vi.mocked(globalThis.fetch).mockRejectedValue(new TypeError("Failed to fetch"));

    await expect(listFeedRequest({ categoryId: 302 }, "tok")).resolves.toEqual({
      updates: [{ id: 2 }],
      offlineCopy: true,
    });
    expect((match.mock.calls[0][0] as Request).url).toContain("/api/feed?categoryId=302");
  });
});
