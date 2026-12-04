/**
 * Shared between the Service Worker (src/sw.ts) and the app: no DOM or
 * WebWorker-only APIs here, so it type-checks in both builds.
 */

export const PUSH_NAVIGATE_MESSAGE = "PRAXIS_PUSH_NAVIGATE";
/** Sent to open tabs when a push arrives, so they refresh the in-app inbox. */
export const PUSH_RECEIVED_MESSAGE = "PRAXIS_PUSH_RECEIVED";

/** Query param used when a tapped notice has to open a brand-new window. */
export const PUSH_NOTIFICATION_QUERY_PARAM = "pushNotification";

export interface PushNavigateMessage {
  type: typeof PUSH_NAVIGATE_MESSAGE;
  url: string;
  notificationId?: number;
}

/**
 * Only same-origin, absolute app paths ("/mensajes/3"), never "//evil.com"
 * or "https://…": a push payload must not be able to send the user off-site.
 */
export function isSafeAppPath(value: unknown): value is string {
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/\\");
}

export function isPushNavigateMessage(value: unknown): value is PushNavigateMessage {
  if (typeof value !== "object" || value === null) return false;
  const message = value as Partial<PushNavigateMessage>;
  return message.type === PUSH_NAVIGATE_MESSAGE && isSafeAppPath(message.url);
}
