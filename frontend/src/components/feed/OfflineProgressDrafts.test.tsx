import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import { renderWithProviders, seedAuth } from "../../test-utils";
import * as api from "../../services/api";
import { listOfflineProgressDrafts, saveOfflineProgressDraft } from "../../services/offlineProgressDrafts";
import OfflineProgressDrafts from "./OfflineProgressDrafts";

const onlineStatus = vi.hoisted(() => ({ isOnline: true }));

vi.mock("../../services/api", async () => {
  const actual = await vi.importActual<typeof import("../../services/api")>("../../services/api");
  return { ...actual, createProgressUpdateRequest: vi.fn() };
});

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

vi.mock("../../hooks/useOnlineStatus", () => ({
  useOnlineStatus: () => onlineStatus.isOnline,
}));

function saveDraft(userId: number, text: string, projectId = 1) {
  return saveOfflineProgressDraft({ userId, projectId, projectName: `Proyecto ${projectId}`, text });
}

async function confirmIn(dialogButton: string) {
  const user = userEvent.setup();
  await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: dialogButton }));
}

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  onlineStatus.isOnline = true;
  seedAuth();
  vi.mocked(api.createProgressUpdateRequest).mockReset();
  vi.mocked(toast.error).mockReset();
  vi.mocked(toast.success).mockReset();
});

describe("OfflineProgressDrafts", () => {
  it("shows only the drafts of the signed-in account", async () => {
    await saveDraft(1, "Avance de mi cuenta");
    await saveDraft(2, "Avance de otra cuenta");

    renderWithProviders(<OfflineProgressDrafts userId={1} />);

    expect(await screen.findByText("Avance de mi cuenta")).toBeInTheDocument();
    expect(screen.queryByText("Avance de otra cuenta")).not.toBeInTheDocument();
  });

  it("shows only the drafts of the given project when projectId is set", async () => {
    await saveDraft(1, "Del proyecto 1", 1);
    await saveDraft(1, "Del proyecto 2", 2);

    renderWithProviders(<OfflineProgressDrafts userId={1} projectId={2} />);

    expect(await screen.findByText("Del proyecto 2")).toBeInTheDocument();
    expect(screen.queryByText("Del proyecto 1")).not.toBeInTheDocument();
  });

  it("renders nothing when there are no drafts", async () => {
    await saveDraft(2, "De otra cuenta");
    const { container } = renderWithProviders(<OfflineProgressDrafts userId={1} />);

    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it("deletes a draft from the device only after confirming", async () => {
    await saveDraft(1, "Borrador a eliminar");
    const user = userEvent.setup();
    renderWithProviders(<OfflineProgressDrafts userId={1} />);

    await user.click(await screen.findByRole("button", { name: "Eliminar" }));
    expect(await listOfflineProgressDrafts(1)).toHaveLength(1);

    await confirmIn("Eliminar");

    await waitFor(() => expect(screen.queryByText("Borrador a eliminar")).not.toBeInTheDocument());
    expect(await listOfflineProgressDrafts(1)).toEqual([]);
    expect(api.createProgressUpdateRequest).not.toHaveBeenCalled();
  });

  it("keeps the draft and explains the error when the server rejects it", async () => {
    await saveDraft(1, "Avance rechazado");
    vi.mocked(api.createProgressUpdateRequest).mockRejectedValue(
      new api.ApiError("Solo los integrantes del proyecto pueden registrar avances.", 403),
    );
    const user = userEvent.setup();
    renderWithProviders(<OfflineProgressDrafts userId={1} />);

    await user.click(await screen.findByRole("button", { name: "Publicar borrador" }));
    await confirmIn("Publicar");

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Solo los integrantes del proyecto pueden registrar avances."),
    );
    expect(screen.getByText("Avance rechazado")).toBeInTheDocument();
    expect(await listOfflineProgressDrafts(1)).toHaveLength(1);
  });

  it("removes the draft from the device after it is published", async () => {
    const draft = await saveDraft(1, "Avance publicado");
    vi.mocked(api.createProgressUpdateRequest).mockResolvedValue({
      id: 9,
      projectId: 1,
      activityId: null,
      authorId: 1,
      text: "Avance publicado",
      postedToFeed: true,
      validated: false,
      createdAt: new Date().toISOString(),
      author: { id: 1, name: "Estudiante" },
      evidence: [],
    });
    const user = userEvent.setup();
    renderWithProviders(<OfflineProgressDrafts userId={1} />);

    await user.click(await screen.findByRole("button", { name: "Publicar borrador" }));
    await confirmIn("Publicar");

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Borrador publicado"));
    expect(vi.mocked(api.createProgressUpdateRequest).mock.calls[0][2]).toMatchObject({
      clientRequestId: draft.id,
    });
    expect(await listOfflineProgressDrafts(1)).toEqual([]);
  });

  it("can't publish while offline, but drafts stay visible", async () => {
    onlineStatus.isOnline = false;
    await saveDraft(1, "Esperando conexión");
    renderWithProviders(<OfflineProgressDrafts userId={1} />);

    expect(await screen.findByText("Esperando conexión")).toBeInTheDocument();
    expect(screen.getByText("Sin conexión: podrás publicarlos cuando vuelva internet.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publicar borrador" })).toBeDisabled();
  });
});
