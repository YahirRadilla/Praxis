import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { renderWithProviders, seedAuth } from "../test-utils";
import { saveOfflineProgressDraft } from "../services/offlineProgressDrafts";
import ConnectionStatus, { RECONNECTED_TOAST_ID } from "./ConnectionStatus";

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), dismiss: vi.fn() },
}));

const navigate = vi.hoisted(() => vi.fn());
vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return { ...actual, useNavigate: () => navigate };
});

let online = true;

function goOffline() {
  online = false;
  act(() => {
    window.dispatchEvent(new Event("offline"));
  });
}

function goOnline() {
  online = true;
  act(() => {
    window.dispatchEvent(new Event("online"));
  });
}

type ToastOptions = { id: string; description?: string; action?: { label: string; onClick: () => void } };

describe("ConnectionStatus", () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    online = true;
    vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
    vi.mocked(toast.success).mockReset();
    vi.mocked(toast.dismiss).mockReset();
    navigate.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows nothing while online, and no toast on first load", () => {
    renderWithProviders(<ConnectionStatus />);

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("shows the offline notice when the connection drops", () => {
    renderWithProviders(<ConnectionStatus />);
    goOffline();

    expect(screen.getByRole("status")).toHaveTextContent(
      "Sin conexión. Puedes ver contenido guardado; los cambios necesitan internet.",
    );
  });

  it("starts with the notice when Praxis opens without connection", () => {
    online = false;
    renderWithProviders(<ConnectionStatus />);

    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("hides the notice and confirms when the connection returns", async () => {
    renderWithProviders(<ConnectionStatus />);
    goOffline();
    goOnline();

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Conexión recuperada", { id: RECONNECTED_TOAST_ID }),
    );
  });

  it("offers to review the account's offline drafts when the connection returns", async () => {
    const auth = seedAuth();
    await saveOfflineProgressDraft({ userId: auth.user.id, projectId: 1, projectName: "P", text: "Uno" });
    await saveOfflineProgressDraft({ userId: auth.user.id, projectId: 1, projectName: "P", text: "Dos" });
    await saveOfflineProgressDraft({ userId: auth.user.id + 1, projectId: 1, projectName: "P", text: "Ajeno" });

    renderWithProviders(<ConnectionStatus />);
    goOffline();
    goOnline();

    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    const [title, options] = vi.mocked(toast.success).mock.calls[0] as [string, ToastOptions];
    expect(title).toBe("Conexión recuperada");
    expect(options.description).toBe("Tienes 2 borradores sin publicar. Revísalos antes de publicarlos.");
    expect(options.action?.label).toBe("Revisar");

    options.action?.onClick();
    expect(navigate).toHaveBeenCalledWith("/inicio");
  });
});
