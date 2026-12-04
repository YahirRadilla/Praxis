import {
  deletePushSubscriptionRequest,
  getVapidPublicKeyRequest,
  savePushSubscriptionRequest,
} from "./api";

/**
 * - unsupported: the browser has no Service Worker / Push / Notification API.
 * - needs-install: iOS/iPadOS Safari only allows push once the app is added
 *   to the home screen.
 * - denied: the user blocked notifications for this site (only the browser
 *   settings can undo that; we must not ask again).
 * - enabled: permission granted and this device has a push subscription.
 * - disabled: supported, not enabled yet (permission "default" or "granted").
 */
export type PushState = "unsupported" | "needs-install" | "denied" | "enabled" | "disabled";

export class PushSetupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PushSetupError";
  }
}

export function isPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

function isIosNotInstalled(): boolean {
  const ua = navigator.userAgent;
  const isIos = /iPad|iPhone|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
  if (!isIos) return false;
  const standalone =
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return !standalone;
}

async function getRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (!isPushSupported()) return null;
  // getRegistration() resolves immediately (unlike `ready`, which never
  // settles when no SW is registered, e.g. some dev setups).
  return (await navigator.serviceWorker.getRegistration()) ?? null;
}

async function getCurrentSubscription(): Promise<PushSubscription | null> {
  const registration = await getRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
}

export async function getPushState(): Promise<PushState> {
  if (!isPushSupported()) return isIosNotInstalled() ? "needs-install" : "unsupported";
  if (Notification.permission === "denied") return "denied";
  if (Notification.permission !== "granted") return "disabled";
  return (await getCurrentSubscription()) ? "enabled" : "disabled";
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

function sameKey(a: ArrayBuffer | null | undefined, b: Uint8Array): boolean {
  if (!a) return false;
  const bytes = new Uint8Array(a);
  return bytes.length === b.length && bytes.every((value, i) => value === b[i]);
}

/**
 * Only call from a click handler: asks for notification permission (the
 * browser shows its prompt here and nowhere else), subscribes this device and
 * stores the subscription in the backend. Returns the resulting state; if
 * the user declines, the in-app inbox keeps working as before.
 */
export async function enablePush(token: string): Promise<PushState> {
  if (!isPushSupported()) return getPushState();

  // First thing in the gesture: Safari ignores requestPermission() if it
  // runs after other awaited work.
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "denied" : "disabled";

  const { publicKey } = await getVapidPublicKeyRequest();
  if (!publicKey) {
    throw new PushSetupError("Los avisos del sistema no están disponibles en este momento.");
  }
  const applicationServerKey = urlBase64ToUint8Array(publicKey);

  const registration = (await getRegistration()) ?? (await navigator.serviceWorker.ready);
  let subscription = await registration.pushManager.getSubscription();

  // A subscription made with an older VAPID key can't receive our pushes.
  if (subscription && !sameKey(subscription.options.applicationServerKey, applicationServerKey)) {
    await subscription.unsubscribe();
    subscription = null;
  }

  subscription ??= await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: applicationServerKey as BufferSource,
  });

  await savePushSubscriptionRequest(token, subscription.toJSON());
  return "enabled";
}

/** Turns push off for this device, in the backend and in the browser. */
export async function disablePush(token: string | null): Promise<PushState> {
  const subscription = await getCurrentSubscription();
  if (subscription) {
    if (token) {
      // Best effort: even if the API call fails, unsubscribing in the browser
      // makes the push service return 410 and the backend prunes the row.
      await deletePushSubscriptionRequest(token, subscription.endpoint).catch(() => undefined);
    }
    await subscription.unsubscribe();
  }
  return getPushState();
}

/**
 * Re-sends this device's subscription so the backend matches what the toggle
 * shows (e.g. after the row was pruned or the browser rotated the endpoint).
 * Silent: never prompts, never throws.
 */
export async function syncPushSubscription(token: string): Promise<void> {
  try {
    if (!isPushSupported() || Notification.permission !== "granted") return;
    const subscription = await getCurrentSubscription();
    if (subscription) await savePushSubscriptionRequest(token, subscription.toJSON());
  } catch {
    // Not critical: the toggle lets the user re-enable explicitly.
  }
}
