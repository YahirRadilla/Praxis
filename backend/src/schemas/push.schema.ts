import { z } from "zod";

/**
 * Hosts of the browsers' push services. The backend POSTs to whatever
 * endpoint a subscription stores, so accepting any HTTPS URL would let an
 * authenticated user make the server send requests to arbitrary hosts
 * (SSRF). Only these services can issue real subscriptions anyway:
 * - fcm.googleapis.com: Chrome, Opera, Samsung Internet, other Chromium.
 * - *.push.services.mozilla.com: Firefox.
 * - *.notify.windows.com: Edge (Windows Push Notification Services).
 * - *.push.apple.com: Safari (macOS, and iOS/iPadOS home-screen apps).
 */
const ALLOWED_PUSH_HOSTS: readonly (string | RegExp)[] = [
  "fcm.googleapis.com",
  /^[a-z0-9-]+\.push\.services\.mozilla\.com$/,
  /^[a-z0-9-]+\.notify\.windows\.com$/,
  /^[a-z0-9-]+\.push\.apple\.com$/,
];

export function isAllowedPushEndpoint(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.port !== "" || url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  return ALLOWED_PUSH_HOSTS.some((allowed) =>
    typeof allowed === "string" ? host === allowed : allowed.test(host),
  );
}

const endpointSchema = z
  .string()
  .max(2048)
  .refine(isAllowedPushEndpoint, "El endpoint no pertenece a un servicio de notificaciones push conocido.");

/** Mirrors `PushSubscription.toJSON()` from the browser. */
export const pushSubscriptionSchema = z.object({
  endpoint: endpointSchema,
  keys: z.object({
    p256dh: z.string().min(1).max(256),
    auth: z.string().min(1).max(256),
  }),
});

/**
 * Deleting only needs to match the stored row, so no host check here: a row
 * saved before the allowlist existed must still be removable.
 */
export const deletePushSubscriptionSchema = z.object({
  endpoint: z.string().min(1).max(2048),
});

export type PushSubscriptionInput = z.infer<typeof pushSubscriptionSchema>;
