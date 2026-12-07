/// <reference lib="webworker" />
/**
 * Praxis Service Worker (built by vite-plugin-pwa with `injectManifest`).
 *
 * Keeps what the former `generateSW` config did — precache the app shell,
 * drop outdated caches, serve index.html for SPA navigations (except /api/) —
 * and adds Web Push: show system notices and open the matching screen when one
 * is tapped. Updates wait for the person to accept them (see SKIP_WAITING).
 */
import { clientsClaim } from "workbox-core";
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";
import {
  isSafeAppPath,
  PUSH_NAVIGATE_MESSAGE,
  PUSH_NOTIFICATION_QUERY_PARAM,
  PUSH_RECEIVED_MESSAGE,
  type PushNavigateMessage,
} from "./services/pushMessages";

declare let self: ServiceWorkerGlobalScope;

// --- Precache, SPA fallback and updates -------------------------------------

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

registerRoute(
  new NavigationRoute(createHandlerBoundToURL("/index.html"), {
    denylist: [/^\/api\//],
  }),
);

// `registerType: "prompt"`: a new version stays waiting, so tabs already
// open keep the precached files they were built with, until the person taps
// "Actualizar" (UpdatePrompt.tsx), which posts SKIP_WAITING. With no tab
// open, the browser activates it on the next visit by itself.
self.addEventListener("message", (event) => {
  if ((event.data as { type?: string } | null)?.type === "SKIP_WAITING") void self.skipWaiting();
});
clientsClaim();

// --- Web Push ----------------------------------------------------------------

interface PushPayload {
  title?: string;
  body?: string;
  url?: string;
  tag?: string;
  notificationId?: number;
}

interface NotificationData {
  url: string;
  notificationId?: number;
}

function parsePayload(event: PushEvent): PushPayload {
  if (!event.data) return {};
  try {
    return event.data.json() as PushPayload;
  } catch {
    return { body: event.data.text() };
  }
}

self.addEventListener("push", (event) => {
  const payload = parsePayload(event);
  const data: NotificationData = {
    url: payload.url && isSafeAppPath(payload.url) ? payload.url : "/inicio",
    notificationId: payload.notificationId,
  };

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(payload.title || "Praxis", {
        body: payload.body ?? "",
        icon: "/favicon-192.png",
        badge: "/favicon-192.png",
        tag: payload.tag,
        data,
      }),
      notifyOpenTabs(),
    ]),
  );
});

/** Lets open tabs refresh the bell/messages badges without waiting for polling. */
async function notifyOpenTabs() {
  const windows = await self.clients.matchAll({ type: "window" });
  for (const client of windows) client.postMessage({ type: PUSH_RECEIVED_MESSAGE });
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = (event.notification.data ?? {}) as Partial<NotificationData>;
  const path = data.url && isSafeAppPath(data.url) ? data.url : "/inicio";

  event.waitUntil(openApp(path, data.notificationId));
});

/**
 * Prefer an already open Praxis tab: focus it and let the React app navigate
 * client-side (keeps state, and it can mark the notification read with the
 * user's token, which the SW doesn't have). Otherwise open a new window; the
 * SPA reads the notification id from the query string in that case.
 */
async function openApp(path: string, notificationId?: number) {
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const appWindow = windows.find((client) => new URL(client.url).origin === self.location.origin);

  if (appWindow) {
    const message: PushNavigateMessage = { type: PUSH_NAVIGATE_MESSAGE, url: path, notificationId };
    appWindow.postMessage(message);
    await appWindow.focus();
    return;
  }

  const url = new URL(path, self.location.origin);
  if (notificationId !== undefined) url.searchParams.set(PUSH_NOTIFICATION_QUERY_PARAM, String(notificationId));
  await self.clients.openWindow(url.pathname + url.search);
}
