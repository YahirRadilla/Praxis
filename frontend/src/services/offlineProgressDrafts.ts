export interface OfflineProgressDraft {
  id: string;
  userId: number;
  projectId: number;
  projectName: string;
  text: string;
  savedAt: number;
}

const DATABASE_NAME = "praxis-offline";
const DATABASE_VERSION = 1;
const STORE_NAME = "progress-drafts";
const USER_INDEX = "by-user";

interface NewOfflineProgressDraft {
  userId: number;
  projectId: number;
  projectName: string;
  text: string;
}

export function isOfflineDraftStorageAvailable(): boolean {
  return typeof indexedDB !== "undefined" && typeof globalThis.crypto?.randomUUID === "function";
}

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("Este navegador no dispone de IndexedDB."));
  }

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        const store = database.createObjectStore(STORE_NAME, {
          keyPath: ["userId", "id"],
        });
        store.createIndex(USER_INDEX, "userId");
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("No se pudo abrir el almacenamiento de borradores."));
    request.onblocked = () =>
      reject(new Error("El almacenamiento de borradores está bloqueado por otra pestaña."));
  });
}

function runTransaction<T>(
  mode: IDBTransactionMode,
  createRequest: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDatabase().then(
    (database) =>
      new Promise<T>((resolve, reject) => {
        let transaction: IDBTransaction;
        let request: IDBRequest<T>;
        let result: T;
        let requestSucceeded = false;
        let settled = false;

        const fail = (error: unknown) => {
          if (settled) return;
          settled = true;
          database.close();
          reject(error);
        };

        try {
          transaction = database.transaction(STORE_NAME, mode);
          request = createRequest(transaction.objectStore(STORE_NAME));
        } catch (error) {
          fail(error);
          return;
        }

        request.onsuccess = () => {
          result = request.result;
          requestSucceeded = true;
        };
        request.onerror = () =>
          fail(request.error ?? new Error("No se pudo completar la operación de borradores."));
        transaction.oncomplete = () => {
          if (settled) return;
          settled = true;
          database.close();
          if (requestSucceeded) resolve(result);
          else reject(new Error("La operación de borradores terminó sin resultado."));
        };
        transaction.onerror = () =>
          fail(transaction.error ?? new Error("Falló la transacción de borradores."));
        transaction.onabort = () =>
          fail(transaction.error ?? new Error("Se canceló la transacción de borradores."));
      }),
  );
}

export async function saveOfflineProgressDraft(
  draft: NewOfflineProgressDraft,
): Promise<OfflineProgressDraft> {
  if (!isOfflineDraftStorageAvailable()) {
    throw new Error("Este navegador no permite guardar borradores sin conexión.");
  }

  const savedDraft: OfflineProgressDraft = {
    ...draft,
    id: globalThis.crypto.randomUUID(),
    savedAt: Date.now(),
  };
  await runTransaction("readwrite", (store) => store.add(savedDraft));
  return savedDraft;
}

export function listOfflineProgressDrafts(userId: number): Promise<OfflineProgressDraft[]> {
  return runTransaction("readonly", (store) => store.index(USER_INDEX).getAll(userId)).then(
    (drafts) => drafts.sort((a, b) => a.savedAt - b.savedAt),
  );
}

export function deleteOfflineProgressDraft(userId: number, draftId: string): Promise<undefined> {
  return runTransaction("readwrite", (store) => store.delete([userId, draftId]));
}
