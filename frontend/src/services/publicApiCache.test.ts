import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchWithPublicCache, prunePublicApiCache } from "./publicApiCache";

describe("fetchWithPublicCache", () => {
  const cache = {
    match: vi.fn(),
    put: vi.fn(),
  };
  const openCache = vi.fn();

  beforeEach(() => {
    cache.match.mockReset().mockResolvedValue(undefined);
    cache.put.mockReset().mockResolvedValue(undefined);
    openCache.mockReset().mockResolvedValue(cache);
    vi.stubGlobal("caches", { open: openCache });
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("uses network-first and stores successful public GET responses", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify([{ id: 1 }]), { status: 200 }));

    const response = await fetchWithPublicCache("https://api.example.test/api/challenges", {}, true);

    await expect(response.json()).resolves.toEqual([{ id: 1 }]);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(cache.put).toHaveBeenCalledTimes(1);
    expect((vi.mocked(fetch).mock.calls[0][0] as Request).credentials).toBe("omit");
    const cachedResponse = cache.put.mock.calls[0][1] as Response;
    expect(cachedResponse.headers.get("X-Praxis-Cached-At")).toMatch(/^\d+$/);
  });

  it("falls back to a recent cached response when the network fails", async () => {
    const cachedResponse = new Response(JSON.stringify([{ id: 2 }]), {
      status: 200,
      headers: { "X-Praxis-Cached-At": String(Date.now()) },
    });
    cache.match.mockResolvedValue(cachedResponse);
    vi.mocked(fetch).mockRejectedValue(new TypeError("offline"));

    const response = await fetchWithPublicCache("https://api.example.test/api/challenges", {}, true);

    await expect(response.json()).resolves.toEqual([{ id: 2 }]);
  });

  it("does not use Cache API for requests carrying an authorization header", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response("[]", { status: 200 }));

    await fetchWithPublicCache(
      "https://api.example.test/api/feed",
      { headers: { Authorization: "Bearer private-token" } },
      true,
    );

    expect(openCache).not.toHaveBeenCalled();
    expect(cache.put).not.toHaveBeenCalled();
  });

  it("does not return a cached response older than seven days", async () => {
    const cachedResponse = new Response("[]", {
      status: 200,
      headers: { "X-Praxis-Cached-At": String(Date.now() - 8 * 24 * 60 * 60 * 1000) },
    });
    cache.match.mockResolvedValue(cachedResponse);
    const networkError = new TypeError("offline");
    vi.mocked(fetch).mockRejectedValue(networkError);

    await expect(
      fetchWithPublicCache("https://api.example.test/api/challenges", {}, true),
    ).rejects.toBe(networkError);
  });
});

describe("prunePublicApiCache", () => {
  const DAY = 24 * 60 * 60 * 1000;
  const NOW = 1_800_000_000_000;
  let store: Map<string, Response>;

  /** Minimal in-memory Cache with the methods the pruning uses. */
  function fakeCache() {
    return {
      keys: vi.fn(async () => [...store.keys()].map((url) => new Request(url))),
      match: vi.fn(async (request: Request) => store.get(request.url)),
      delete: vi.fn(async (request: Request) => store.delete(request.url)),
    };
  }

  function cached(path: string, cachedAt: number | null) {
    const headers = cachedAt === null ? undefined : { "X-Praxis-Cached-At": String(cachedAt) };
    store.set(`https://api.example.test${path}`, new Response("[]", { headers }));
  }

  function remaining() {
    return [...store.keys()].map((url) => new URL(url).pathname + new URL(url).search).sort();
  }

  beforeEach(() => {
    store = new Map();
    vi.stubGlobal("caches", { open: vi.fn(async () => fakeCache()) });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("deletes responses past the 7-day limit or without a saved date", async () => {
    cached("/api/challenges", NOW - 1 * DAY);
    cached("/api/projects?q=agua", NOW - 8 * DAY);
    cached("/api/sdgs", null);

    expect(await prunePublicApiCache(100, NOW)).toBe(2);
    expect(remaining()).toEqual(["/api/challenges"]);
  });

  it("keeps at most the given number of responses, dropping the oldest first", async () => {
    cached("/api/projects?q=a", NOW - 3 * DAY);
    cached("/api/projects?q=b", NOW - 1 * DAY);
    cached("/api/projects?q=c", NOW - 2 * DAY);
    cached("/api/projects?q=d", NOW - 4 * DAY);

    expect(await prunePublicApiCache(2, NOW)).toBe(2);
    expect(remaining()).toEqual(["/api/projects?q=b", "/api/projects?q=c"]);
  });

  it("never throws when Cache Storage fails or is missing", async () => {
    vi.stubGlobal("caches", { open: vi.fn().mockRejectedValue(new Error("SecurityError")) });
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await expect(prunePublicApiCache()).resolves.toBe(0);

    vi.unstubAllGlobals();
    // @ts-expect-error simulating a browser without Cache Storage
    delete globalThis.caches;
    await expect(prunePublicApiCache()).resolves.toBe(0);
  });
});
