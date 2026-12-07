/**
 * Recovers from a page chunk that no longer exists after a deploy.
 *
 * Every page is a lazy-loaded chunk with a hashed name. A tab opened before a
 * deploy still points at the old names; once they are gone, Render answers
 * with index.html and the dynamic import fails. Vite reports that failure as
 * a `vite:preloadError` event; reloading once picks up the new index.html
 * (and the new Service Worker precache) so the page loads normally.
 *
 * The reload is attempted at most once per RELOAD_WINDOW_MS, so a chunk that
 * keeps failing for another reason (e.g. no connection) ends in the error
 * screen instead of a reload loop.
 */
export const CHUNK_RELOAD_KEY = "praxis:chunk-reload-at";
const RELOAD_WINDOW_MS = 10_000;

let reloadPending = false;

/** True while the page is reloading to fetch the latest version. */
export function isReloadingForNewVersion(): boolean {
  return reloadPending;
}

function readLastReload(): number {
  try {
    return Number(sessionStorage.getItem(CHUNK_RELOAD_KEY)) || 0;
  } catch {
    return 0;
  }
}

function writeLastReload(timestamp: number): boolean {
  try {
    sessionStorage.setItem(CHUNK_RELOAD_KEY, String(timestamp));
    return true;
  } catch {
    // Without sessionStorage there is no loop guard, so don't auto-reload.
    return false;
  }
}

/**
 * Handles one failed chunk load. Returns true when a reload was started.
 * Exported for tests; the app uses installChunkReloadHandler.
 */
export function handleChunkLoadError(reload: () => void = () => window.location.reload()): boolean {
  if (reloadPending) return true;
  // Offline, a reload can't fetch anything newer: let the error screen explain.
  if (!navigator.onLine) return false;

  const now = Date.now();
  if (now - readLastReload() < RELOAD_WINDOW_MS) return false;
  if (!writeLastReload(now)) return false;

  reloadPending = true;
  reload();
  return true;
}

/** Listens for Vite's chunk load failures. Call once, before rendering. */
export function installChunkReloadHandler(): void {
  // The event is not prevented: the import still rejects, so the error
  // boundary shows "Cargando la versión más reciente…" until the reload.
  window.addEventListener("vite:preloadError", () => {
    handleChunkLoadError();
  });
}

/** Test helper: resets the module-level state between tests. */
export function resetChunkReloadState(): void {
  reloadPending = false;
}
