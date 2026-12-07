import { useEffect } from "react";
import { toast } from "sonner";
import { useRegisterSW } from "virtual:pwa-register/react";

export const UPDATE_TOAST_ID = "praxis-update-available";
/** How often an open tab (or the installed app) asks for a new version. */
export const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000;
/** Don't check again on tab focus if the last check was this recent. */
const MIN_CHECK_GAP_MS = 5 * 60 * 1000;

let lastCheck = 0;
let stopChecks: (() => void) | null = null;
let reloading = false;

function checkForUpdate(registration: ServiceWorkerRegistration) {
  if (!navigator.onLine || registration.installing) return;
  lastCheck = Date.now();
  registration.update().catch(() => undefined);
}

/**
 * The browser only looks for a new Service Worker on full page loads, and an
 * SPA (or an installed app left open for days) rarely has one. Check hourly
 * and when the person comes back to the tab.
 */
export function scheduleUpdateChecks(registration: ServiceWorkerRegistration) {
  if (stopChecks) return;
  lastCheck = Date.now();

  const interval = window.setInterval(() => checkForUpdate(registration), UPDATE_CHECK_INTERVAL_MS);
  const onVisible = () => {
    if (document.visibilityState === "visible" && Date.now() - lastCheck >= MIN_CHECK_GAP_MS) {
      checkForUpdate(registration);
    }
  };
  document.addEventListener("visibilitychange", onVisible);

  stopChecks = () => {
    window.clearInterval(interval);
    document.removeEventListener("visibilitychange", onVisible);
  };
}

/** Test helper: stops the checks and resets the module-level state. */
export function resetUpdateChecks() {
  stopChecks?.();
  stopChecks = null;
  lastCheck = 0;
  reloading = false;
}

/** Reloads once, whichever signal arrives first. */
function reloadOnce() {
  if (reloading) return;
  reloading = true;
  window.location.reload();
}

/**
 * Activates the waiting version and reloads once it controls the page.
 * workbox-window only reloads by itself when the page already had a Service
 * Worker at registration time, so a first visit followed by a deploy in the
 * same session would otherwise stay on the old page; listening for the
 * controller change covers that case too.
 */
export function applyUpdate(updateServiceWorker: (reloadPage?: boolean) => Promise<void>) {
  navigator.serviceWorker?.addEventListener("controllerchange", reloadOnce, { once: true });
  return updateServiceWorker(true);
}

/**
 * Registers the Service Worker and, when a new version of Praxis is waiting,
 * shows a notice to apply it. Nothing reloads by itself, so a half-written
 * form is never lost: the person picks the moment. Without an answer, the new
 * version is used the next time Praxis is opened with no other tab open.
 */
function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    // Register after the window load event, so it doesn't compete with the
    // first render (same timing as the former deferred registerSW.js).
    immediate: false,
    onNeedReload: reloadOnce,
    onRegisteredSW(_swUrl, registration) {
      if (registration) scheduleUpdateChecks(registration);
    },
    onRegisterError(error) {
      console.warn("No se pudo registrar el Service Worker de Praxis.", error);
    },
  });

  useEffect(() => {
    if (!needRefresh) return;
    toast("Hay una versión nueva de Praxis", {
      id: UPDATE_TOAST_ID,
      description: "Actualiza para usar los últimos cambios. Guarda antes lo que estés escribiendo.",
      duration: Infinity,
      action: {
        label: "Actualizar",
        onClick: () => void applyUpdate(updateServiceWorker),
      },
      cancel: {
        label: "Más tarde",
        onClick: () => setNeedRefresh(false),
      },
    });
  }, [needRefresh, setNeedRefresh, updateServiceWorker]);

  return null;
}

export default UpdatePrompt;
