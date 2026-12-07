import { describe, expect, it, vi, beforeEach } from "vitest";
import userEvent from "@testing-library/user-event";
import { screen, waitFor, within } from "@testing-library/react";
import { renderWithProviders, seedAuth } from "../../test-utils";
import FeedComposer from "./FeedComposer";
import * as api from "../../services/api";
import { toast } from "sonner";
import type { Project } from "../../types/project";
import * as offlineDrafts from "../../services/offlineProgressDrafts";

const onlineStatus = vi.hoisted(() => ({ isOnline: true }));

vi.mock("../../services/api", async () => {
  const actual = await vi.importActual<typeof import("../../services/api")>("../../services/api");
  return {
    ...actual,
    listMyProjectsRequest: vi.fn(),
    uploadFileRequest: vi.fn(),
    createProgressUpdateRequest: vi.fn(),
  };
});

// `renderWithProviders` doesn't mount a <Toaster/>, so sonner's real
// toast.* calls render nothing to assert on — spy on the module instead.
vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

vi.mock("../../services/offlineProgressDrafts", () => ({
  saveOfflineProgressDraft: vi.fn(),
  listOfflineProgressDrafts: vi.fn(),
  deleteOfflineProgressDraft: vi.fn(),
  isOfflineDraftStorageAvailable: vi.fn(() => true),
  savePostableProjects: vi.fn(() => Promise.resolve()),
  loadPostableProjects: vi.fn(() => Promise.resolve(null)),
}));

vi.mock("../../hooks/useOnlineStatus", () => ({
  useOnlineStatus: () => onlineStatus.isOnline,
}));

function projectFixture(overrides: Partial<Project> = {}): Project {
  return {
    id: 1,
    name: "Proyecto Agua Limpia",
    description: "Descripción",
    problemStatement: "",
    objectives: "",
    extendedInfo: null,
    visibility: "PUBLIC",
    archived: false,
    archivedAt: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ownerId: 1,
    teacherId: null,
    organizationId: null,
    owner: { id: 1, name: "Dueña", accountType: "STUDENT" },
    teacher: null,
    organization: null,
    sdgs: [],
    categories: [],
    challenge: null,
    classGroup: null,
    viewer: {
      isOwner: true,
      isMember: true,
      isEvaluator: false,
      pendingRequest: null,
      canRequestToJoin: false,
      canPost: true,
      canSubmitDictamen: false,
      canSeeBoard: true,
    },
    ...overrides,
  };
}

function makeFile(name: string, type: string, sizeBytes = 1024): File {
  const file = new File([new Uint8Array(sizeBytes)], name, { type });
  return file;
}

/** A controllable upload promise so a test can assert mid-flight state
 * before resolving it. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function openComposer() {
  const user = userEvent.setup();
  renderWithProviders(<FeedComposer />);
  await user.click(screen.getByText("Comparte un avance de tu proyecto"));
  return user;
}

// jsdom doesn't implement these — the composer calls them for image
// thumbnail previews, so stub them for every test in this file.
beforeEach(() => {
  onlineStatus.isOnline = true;
  URL.createObjectURL = vi.fn(() => "blob:mock-url");
  URL.revokeObjectURL = vi.fn();
  vi.mocked(api.listMyProjectsRequest).mockReset();
  vi.mocked(api.uploadFileRequest).mockReset();
  vi.mocked(api.createProgressUpdateRequest).mockReset();
  vi.mocked(offlineDrafts.saveOfflineProgressDraft).mockReset();
  vi.mocked(offlineDrafts.listOfflineProgressDrafts).mockReset().mockResolvedValue([]);
  vi.mocked(offlineDrafts.deleteOfflineProgressDraft).mockReset().mockResolvedValue(undefined);
  vi.mocked(offlineDrafts.savePostableProjects).mockReset().mockResolvedValue(1);
  vi.mocked(offlineDrafts.loadPostableProjects).mockReset().mockResolvedValue(null);
  vi.mocked(toast.error).mockReset();
  vi.mocked(toast.success).mockReset();
  vi.mocked(api.listMyProjectsRequest).mockResolvedValue([projectFixture()]);
});

describe("FeedComposer — offline drafts", () => {
  it("saves on this device the projects the person can post to (id and name only)", async () => {
    seedAuth();
    vi.mocked(api.listMyProjectsRequest).mockResolvedValue([
      projectFixture(),
      projectFixture({
        id: 2,
        name: "Proyecto como evaluadora",
        viewer: { ...projectFixture().viewer!, canPost: false },
      }),
    ]);

    renderWithProviders(<FeedComposer />);

    await waitFor(() =>
      expect(offlineDrafts.savePostableProjects).toHaveBeenCalledWith(1, [
        { id: 1, name: "Proyecto Agua Limpia" },
      ]),
    );
    expect(offlineDrafts.loadPostableProjects).not.toHaveBeenCalled();
  });

  it("offers the projects saved on this device when Praxis opens with no connection", async () => {
    seedAuth();
    onlineStatus.isOnline = false;
    vi.mocked(api.listMyProjectsRequest).mockRejectedValue(new TypeError("Failed to fetch"));
    vi.mocked(offlineDrafts.loadPostableProjects).mockResolvedValue([{ id: 5, name: "Huerto escolar" }]);
    vi.mocked(offlineDrafts.saveOfflineProgressDraft).mockResolvedValue({
      id: "draft-5",
      userId: 1,
      projectId: 5,
      projectName: "Huerto escolar",
      text: "Avance en el campo",
      savedAt: Date.now(),
    });

    const user = await openComposer();
    expect(await screen.findByRole("option", { name: "Huerto escolar" })).toBeInTheDocument();
    expect(
      screen.getByText("Sin conexión con Praxis: se muestran tus proyectos guardados en este dispositivo."),
    ).toBeInTheDocument();
    expect(offlineDrafts.loadPostableProjects).toHaveBeenCalledWith(1);

    await user.selectOptions(screen.getByRole("combobox"), "5");
    await user.type(screen.getByPlaceholderText("¿Qué avanzaste?"), "Avance en el campo");
    await user.click(screen.getByRole("button", { name: "Guardar borrador" }));

    await waitFor(() =>
      expect(offlineDrafts.saveOfflineProgressDraft).toHaveBeenCalledWith({
        userId: 1,
        projectId: 5,
        projectName: "Huerto escolar",
        text: "Avance en el campo",
      }),
    );
  });

  it("stores text locally while offline instead of sending a progress update", async () => {
    seedAuth();
    vi.mocked(offlineDrafts.saveOfflineProgressDraft).mockResolvedValue({
      id: "draft-1",
      userId: 1,
      projectId: 1,
      projectName: "Proyecto Agua Limpia",
      text: "Avance guardado",
      savedAt: Date.now(),
    });

    onlineStatus.isOnline = false;
    const user = await openComposer();
    await user.selectOptions(screen.getByRole("combobox"), "1");
    await user.type(screen.getByPlaceholderText("¿Qué avanzaste?"), "Avance guardado");
    await user.click(screen.getByRole("button", { name: "Guardar borrador" }));

    await waitFor(() =>
      expect(offlineDrafts.saveOfflineProgressDraft).toHaveBeenCalledWith({
        userId: 1,
        projectId: 1,
        projectName: "Proyecto Agua Limpia",
        text: "Avance guardado",
      }),
    );
    expect(api.createProgressUpdateRequest).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith(
      "Avance guardado en este dispositivo; no se publicará automáticamente.",
    );
  });

  it("does not discard a link when the offline draft format cannot preserve evidence", async () => {
    seedAuth();
    onlineStatus.isOnline = false;
    const user = await openComposer();
    await user.selectOptions(screen.getByRole("combobox"), "1");
    await user.type(screen.getByPlaceholderText("¿Qué avanzaste?"), "Avance con evidencia");
    await user.type(
      screen.getByPlaceholderText("Enlace a evidencia (opcional)"),
      "https://example.test/evidence",
    );
    await user.click(screen.getByRole("button", { name: "Guardar borrador" }));

    expect(offlineDrafts.saveOfflineProgressDraft).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith(
      "Sin conexión solo se pueden guardar borradores de texto. Quita los adjuntos y el enlace.",
    );
  });

  it("requires explicit confirmation before publishing a stored draft", async () => {
    seedAuth();
    vi.mocked(offlineDrafts.listOfflineProgressDrafts).mockResolvedValue([
      {
        id: "draft-1",
        userId: 1,
        projectId: 1,
        projectName: "Proyecto Agua Limpia",
        text: "Avance pendiente",
        savedAt: Date.now(),
      },
    ]);
    vi.mocked(api.createProgressUpdateRequest).mockResolvedValue({
      id: 2,
      projectId: 1,
      activityId: null,
      authorId: 1,
      text: "Avance pendiente",
      postedToFeed: true,
      validated: false,
      createdAt: new Date().toISOString(),
      author: { id: 1, name: "Estudiante" },
      evidence: [],
    });

    const user = await openComposer();
    await screen.findByText("Borradores guardados en este dispositivo");
    expect(api.createProgressUpdateRequest).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Publicar borrador" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Publicar" }));

    await waitFor(() => expect(api.createProgressUpdateRequest).toHaveBeenCalled());
    expect(vi.mocked(api.createProgressUpdateRequest).mock.calls[0][2]).toMatchObject({
      text: "Avance pendiente",
      clientRequestId: "draft-1",
    });
    expect(offlineDrafts.deleteOfflineProgressDraft).toHaveBeenCalledWith(1, "draft-1");
  });

  it("keeps the draft when publishing fails and retries with the same idempotency key", async () => {
    seedAuth();
    vi.mocked(offlineDrafts.listOfflineProgressDrafts).mockResolvedValue([
      {
        id: "draft-7",
        userId: 1,
        projectId: 1,
        projectName: "Proyecto Agua Limpia",
        text: "Avance pendiente",
        savedAt: Date.now(),
      },
    ]);
    // The connection drops before the response arrives (the server may have
    // saved the post anyway); the second attempt succeeds.
    vi.mocked(api.createProgressUpdateRequest)
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce({
        id: 3,
        projectId: 1,
        activityId: null,
        authorId: 1,
        text: "Avance pendiente",
        postedToFeed: true,
        validated: false,
        createdAt: new Date().toISOString(),
        author: { id: 1, name: "Estudiante" },
        evidence: [],
      });

    const user = await openComposer();
    await screen.findByText("Borradores guardados en este dispositivo");

    await user.click(screen.getByRole("button", { name: "Publicar borrador" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Publicar" }));
    await waitFor(() => expect(api.createProgressUpdateRequest).toHaveBeenCalledTimes(1));
    expect(offlineDrafts.deleteOfflineProgressDraft).not.toHaveBeenCalled();

    await user.click(await screen.findByRole("button", { name: "Publicar borrador" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Publicar" }));
    await waitFor(() => expect(api.createProgressUpdateRequest).toHaveBeenCalledTimes(2));

    const keys = vi.mocked(api.createProgressUpdateRequest).mock.calls.map((call) => call[2].clientRequestId);
    expect(keys).toEqual(["draft-7", "draft-7"]);
    await waitFor(() => expect(offlineDrafts.deleteOfflineProgressDraft).toHaveBeenCalledWith(1, "draft-7"));
  });
});

describe("FeedComposer — idempotent publish", () => {
  const published = {
    id: 1,
    projectId: 1,
    activityId: null,
    authorId: 1,
    text: "x",
    postedToFeed: true,
    validated: false,
    createdAt: new Date().toISOString(),
    author: { id: 1, name: "Estudiante" },
    evidence: [],
  };

  function sentKeys() {
    return vi.mocked(api.createProgressUpdateRequest).mock.calls.map((call) => call[2].clientRequestId);
  }

  async function writeAndPublish(user: Awaited<ReturnType<typeof openComposer>>, text: string) {
    await user.selectOptions(screen.getByRole("combobox"), "1");
    const textarea = screen.getByPlaceholderText("¿Qué avanzaste?");
    await user.clear(textarea);
    await user.type(textarea, text);
    await user.click(screen.getByRole("button", { name: "Publicar" }));
  }

  it("reuses the key when the same content is retried after a failed request", async () => {
    seedAuth();
    vi.mocked(api.createProgressUpdateRequest)
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(published);
    const user = await openComposer();

    await writeAndPublish(user, "Avance");
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    await user.click(screen.getByRole("button", { name: "Publicar" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Avance publicado"));

    const [first, retry] = sentKeys();
    expect(first).toMatch(/^[0-9a-f-]{36}$/);
    expect(retry).toBe(first);
  });

  it("uses a new key when the content changed before retrying", async () => {
    seedAuth();
    vi.mocked(api.createProgressUpdateRequest)
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(published);
    const user = await openComposer();

    await writeAndPublish(user, "Avance");
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    await writeAndPublish(user, "Avance corregido");
    await waitFor(() => expect(toast.success).toHaveBeenCalled());

    const [first, second] = sentKeys();
    expect(second).not.toBe(first);
  });

  it("uses a new key for the next post after one was published", async () => {
    seedAuth();
    vi.mocked(api.createProgressUpdateRequest).mockResolvedValue(published);
    const user = await openComposer();

    await writeAndPublish(user, "Mismo texto");
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1));
    await user.click(screen.getByText("Comparte un avance de tu proyecto"));
    await writeAndPublish(user, "Mismo texto");
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(2));

    const [first, second] = sentKeys();
    expect(second).not.toBe(first);
  });
});

describe("FeedComposer — file uploads", () => {
  it("uploads each selected file (images + PDF) individually", async () => {
    seedAuth();
    vi.mocked(api.uploadFileRequest).mockImplementation((_token, file: File) =>
      Promise.resolve({
        url: `https://cdn.example.com/${file.name}`,
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
      }),
    );

    const user = await openComposer();
    const input = screen.getByLabelText("Adjuntar archivos");
    const files = [
      makeFile("img1.jpg", "image/jpeg"),
      makeFile("img2.png", "image/png"),
      makeFile("doc.pdf", "application/pdf"),
    ];

    await user.upload(input, files);

    await waitFor(() => expect(api.uploadFileRequest).toHaveBeenCalledTimes(3));
  });

  it("disables Publicar while an upload is still pending, then enables it once resolved", async () => {
    seedAuth();
    const pending = deferred<{ url: string; fileName: string; mimeType: string; sizeBytes: number }>();
    vi.mocked(api.uploadFileRequest).mockReturnValue(pending.promise);

    const user = await openComposer();
    const input = screen.getByLabelText("Adjuntar archivos");
    await user.upload(input, makeFile("img1.jpg", "image/jpeg"));

    const publishButton = screen.getByRole("button", { name: "Publicar" });
    expect(publishButton).toBeDisabled();

    pending.resolve({
      url: "https://cdn.example.com/img1.jpg",
      fileName: "img1.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 1024,
    });

    await waitFor(() => expect(publishButton).not.toBeDisabled());
  });

  it("submits FILE evidence for every successfully uploaded attachment", async () => {
    seedAuth();
    vi.mocked(api.uploadFileRequest).mockImplementation((_token, file: File) =>
      Promise.resolve({
        url: `https://cdn.example.com/${file.name}`,
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
      }),
    );
    vi.mocked(api.createProgressUpdateRequest).mockResolvedValue({
      id: 1,
      projectId: 1,
      activityId: null,
      authorId: 1,
      text: "Avance",
      postedToFeed: true,
      validated: false,
      createdAt: new Date().toISOString(),
      author: { id: 1, name: "Estudiante" },
      evidence: [],
    });

    const user = await openComposer();
    await user.selectOptions(screen.getByRole("combobox"), "1");
    await user.type(screen.getByPlaceholderText("¿Qué avanzaste?"), "Avance");

    const input = screen.getByLabelText("Adjuntar archivos");
    const files = [
      makeFile("img1.jpg", "image/jpeg"),
      makeFile("img2.png", "image/png"),
      makeFile("doc.pdf", "application/pdf"),
    ];
    await user.upload(input, files);

    await waitFor(() => expect(api.uploadFileRequest).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(screen.getByRole("button", { name: "Publicar" })).not.toBeDisabled());

    await user.click(screen.getByRole("button", { name: "Publicar" }));

    await waitFor(() => expect(api.createProgressUpdateRequest).toHaveBeenCalled());
    const payload = vi.mocked(api.createProgressUpdateRequest).mock.calls[0][2];
    expect(payload.evidence).toHaveLength(3);
    expect(payload.evidence).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "FILE", url: "https://cdn.example.com/img1.jpg", fileName: "img1.jpg" }),
        expect.objectContaining({ type: "FILE", url: "https://cdn.example.com/img2.png", fileName: "img2.png" }),
        expect.objectContaining({ type: "FILE", url: "https://cdn.example.com/doc.pdf", fileName: "doc.pdf" }),
      ]),
    );
  });

  it("includes the URL input as an extra LINK item alongside uploaded FILE evidence", async () => {
    seedAuth();
    vi.mocked(api.uploadFileRequest).mockResolvedValue({
      url: "https://cdn.example.com/img1.jpg",
      fileName: "img1.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 1024,
    });
    vi.mocked(api.createProgressUpdateRequest).mockResolvedValue({
      id: 1,
      projectId: 1,
      activityId: null,
      authorId: 1,
      text: "Avance",
      postedToFeed: true,
      validated: false,
      createdAt: new Date().toISOString(),
      author: { id: 1, name: "Estudiante" },
      evidence: [],
    });

    const user = await openComposer();
    await user.selectOptions(screen.getByRole("combobox"), "1");
    await user.type(screen.getByPlaceholderText("¿Qué avanzaste?"), "Avance");
    await user.type(
      screen.getByPlaceholderText("Enlace a evidencia (opcional)"),
      "https://example.com/extra",
    );

    const input = screen.getByLabelText("Adjuntar archivos");
    await user.upload(input, makeFile("img1.jpg", "image/jpeg"));

    await waitFor(() => expect(screen.getByRole("button", { name: "Publicar" })).not.toBeDisabled());
    await user.click(screen.getByRole("button", { name: "Publicar" }));

    await waitFor(() => expect(api.createProgressUpdateRequest).toHaveBeenCalled());
    const payload = vi.mocked(api.createProgressUpdateRequest).mock.calls[0][2];
    expect(payload.evidence).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "FILE", url: "https://cdn.example.com/img1.jpg" }),
        expect.objectContaining({ type: "LINK", url: "https://example.com/extra" }),
      ]),
    );
  });

  it("rejects a file over 10MB without calling uploadFileRequest for it", async () => {
    seedAuth();
    const user = await openComposer();
    const input = screen.getByLabelText("Adjuntar archivos");
    const tooLarge = makeFile("huge.jpg", "image/jpeg", 11 * 1024 * 1024);

    await user.upload(input, tooLarge);

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("supera el límite de 10 MB")),
    );
    expect(api.uploadFileRequest).not.toHaveBeenCalled();
  });

  it("resolves two concurrently selected files independently, even when the second one's response arrives first", async () => {
    seedAuth();
    const defs = {
      "img1.jpg": deferred<{ url: string; fileName: string; mimeType: string; sizeBytes: number }>(),
      "img2.png": deferred<{ url: string; fileName: string; mimeType: string; sizeBytes: number }>(),
    };
    vi.mocked(api.uploadFileRequest).mockImplementation((_token, file: File) =>
      defs[file.name as keyof typeof defs].promise,
    );

    const user = await openComposer();
    const input = screen.getByLabelText("Adjuntar archivos");
    await user.upload(input, [makeFile("img1.jpg", "image/jpeg"), makeFile("img2.png", "image/png")]);

    await waitFor(() => expect(api.uploadFileRequest).toHaveBeenCalledTimes(2));

    // Out-of-order resolution: the second file's response lands first —
    // both must still reach "done" on their own, independently.
    defs["img2.png"].resolve({
      url: "https://cdn.example.com/img2.png",
      fileName: "img2.png",
      mimeType: "image/png",
      sizeBytes: 1024,
    });
    await waitFor(() =>
      expect(screen.getByLabelText("Ver vista previa de img2.png")).toBeInTheDocument(),
    );

    defs["img1.jpg"].resolve({
      url: "https://cdn.example.com/img1.jpg",
      fileName: "img1.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 1024,
    });
    await waitFor(() =>
      expect(screen.getByLabelText("Ver vista previa de img1.jpg")).toBeInTheDocument(),
    );
  });

  it("rejects a second PDF while one is already attached/attaching", async () => {
    seedAuth();
    const pending = deferred<{ url: string; fileName: string; mimeType: string; sizeBytes: number }>();
    vi.mocked(api.uploadFileRequest).mockReturnValue(pending.promise);

    const user = await openComposer();
    const input = screen.getByLabelText("Adjuntar archivos");

    await user.upload(input, makeFile("doc1.pdf", "application/pdf"));
    expect(api.uploadFileRequest).toHaveBeenCalledTimes(1);

    await user.upload(input, makeFile("doc2.pdf", "application/pdf"));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("un PDF por publicación")),
    );
    expect(api.uploadFileRequest).toHaveBeenCalledTimes(1);
  });
});

describe("FeedComposer — required text field hint (replaces native browser validation)", () => {
  it("blocks submission and shows a custom hint when the text is empty, then succeeds once filled", async () => {
    seedAuth();
    vi.mocked(api.createProgressUpdateRequest).mockResolvedValue({
      id: 1,
      projectId: 1,
      activityId: null,
      authorId: 1,
      text: "Avance",
      postedToFeed: true,
      validated: false,
      createdAt: new Date().toISOString(),
      author: { id: 1, name: "Estudiante" },
      evidence: [],
    });

    const user = await openComposer();
    await user.selectOptions(screen.getByRole("combobox"), "1");

    // Submitting with the required textarea empty must not call the
    // create-post API, and must show the custom hint instead of relying on
    // the browser's native HTML5 validation popup.
    await user.click(screen.getByRole("button", { name: "Publicar" }));

    expect(await screen.findByText("Completa este campo.")).toBeInTheDocument();
    expect(api.createProgressUpdateRequest).not.toHaveBeenCalled();

    // Typing into the flagged field and resubmitting succeeds.
    await user.type(screen.getByPlaceholderText("¿Qué avanzaste?"), "Avance");
    await user.click(screen.getByRole("button", { name: "Publicar" }));

    await waitFor(() => expect(api.createProgressUpdateRequest).toHaveBeenCalled());
  });
});
