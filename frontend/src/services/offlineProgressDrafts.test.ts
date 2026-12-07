import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearPostableProjects,
  deleteOfflineProgressDraft,
  isOfflineDraftStorageAvailable,
  listOfflineProgressDrafts,
  loadPostableProjects,
  saveOfflineProgressDraft,
  savePostableProjects,
} from "./offlineProgressDrafts";

function draftFor(userId: number, text: string, projectId = 10) {
  return { userId, projectId, projectName: `Proyecto ${projectId}`, text };
}

describe("offlineProgressDrafts (IndexedDB)", () => {
  beforeEach(() => {
    // A fresh, empty database for every test.
    globalThis.indexedDB = new IDBFactory();
    vi.restoreAllMocks();
  });

  it("saves a draft with a UUID id and the time it was saved", async () => {
    const saved = await saveOfflineProgressDraft(draftFor(1, "Avance sin conexión"));

    expect(saved.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(saved.savedAt).toBeLessThanOrEqual(Date.now());
    expect(await listOfflineProgressDrafts(1)).toEqual([saved]);
  });

  it("lists drafts oldest first", async () => {
    const now = vi.spyOn(Date, "now");
    now.mockReturnValue(2_000);
    await saveOfflineProgressDraft(draftFor(1, "Segundo"));
    now.mockReturnValue(1_000);
    await saveOfflineProgressDraft(draftFor(1, "Primero"));
    now.mockRestore();

    const drafts = await listOfflineProgressDrafts(1);
    expect(drafts.map((draft) => draft.text)).toEqual(["Primero", "Segundo"]);
  });

  it("keeps each account's drafts separate on a shared device", async () => {
    await saveOfflineProgressDraft(draftFor(1, "De la cuenta 1"));
    await saveOfflineProgressDraft(draftFor(2, "De la cuenta 2"));

    expect((await listOfflineProgressDrafts(1)).map((draft) => draft.text)).toEqual(["De la cuenta 1"]);
    expect((await listOfflineProgressDrafts(2)).map((draft) => draft.text)).toEqual(["De la cuenta 2"]);
    expect(await listOfflineProgressDrafts(3)).toEqual([]);
  });

  it("deletes only the given draft of the given account", async () => {
    const keep = await saveOfflineProgressDraft(draftFor(1, "Se queda"));
    const remove = await saveOfflineProgressDraft(draftFor(1, "Se borra"));
    const otherAccount = await saveOfflineProgressDraft(draftFor(2, "Otra cuenta"));

    await deleteOfflineProgressDraft(1, remove.id);
    // Another account can't delete it even knowing the id.
    await deleteOfflineProgressDraft(1, otherAccount.id);

    expect(await listOfflineProgressDrafts(1)).toEqual([keep]);
    expect(await listOfflineProgressDrafts(2)).toEqual([otherAccount]);
  });

  it("saves each account's postable projects (only id and name) and replaces the previous list", async () => {
    await savePostableProjects(1, [{ id: 1, name: "Viejo" }]);
    // A full project object: only id and name may be stored.
    const fullProject = { id: 2, name: "Huerto", description: "privada" };
    await savePostableProjects(1, [fullProject]);
    await savePostableProjects(2, [{ id: 3, name: "De otra cuenta" }]);

    expect(await loadPostableProjects(1)).toEqual([{ id: 2, name: "Huerto" }]);
    expect(await loadPostableProjects(2)).toEqual([{ id: 3, name: "De otra cuenta" }]);
    expect(await loadPostableProjects(9)).toBeNull();
  });

  it("forgets an account's projects on logout but keeps its drafts", async () => {
    await savePostableProjects(1, [{ id: 1, name: "Agua" }]);
    const draft = await saveOfflineProgressDraft(draftFor(1, "Pendiente"));

    await clearPostableProjects(1);

    expect(await loadPostableProjects(1)).toBeNull();
    expect(await listOfflineProgressDrafts(1)).toEqual([draft]);
  });

  it("upgrades a v1 database without losing its drafts", async () => {
    // Create the v1 schema the first release shipped (drafts store only).
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("praxis-offline", 1);
      request.onupgradeneeded = () => {
        const store = request.result.createObjectStore("progress-drafts", { keyPath: ["userId", "id"] });
        store.createIndex("by-user", "userId");
        store.add({ id: "v1-draft", userId: 1, projectId: 1, projectName: "P", text: "De v1", savedAt: 1 });
      };
      request.onsuccess = () => {
        request.result.close();
        resolve();
      };
      request.onerror = () => reject(request.error);
    });

    expect((await listOfflineProgressDrafts(1)).map((draft) => draft.text)).toEqual(["De v1"]);
    await savePostableProjects(1, [{ id: 1, name: "P" }]);
    expect(await loadPostableProjects(1)).toEqual([{ id: 1, name: "P" }]);
  });

  it("reports storage as unavailable without IndexedDB and rejects saving", async () => {
    // @ts-expect-error simulating a browser without IndexedDB
    delete globalThis.indexedDB;

    expect(isOfflineDraftStorageAvailable()).toBe(false);
    await expect(saveOfflineProgressDraft(draftFor(1, "Texto"))).rejects.toThrow(
      "Este navegador no permite guardar borradores sin conexión.",
    );
    await expect(listOfflineProgressDrafts(1)).rejects.toThrow("Este navegador no dispone de IndexedDB.");
  });
});
