import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  deleteOfflineProgressDraft,
  isOfflineDraftStorageAvailable,
  listOfflineProgressDrafts,
  saveOfflineProgressDraft,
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
