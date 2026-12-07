import type { NotificationType } from "@prisma/client";
import {
  deletePushSubscriptionByEndpoint,
  deletePushSubscriptionForUser,
  listPushSubscriptionsForUser,
  pruneOldPushSubscriptions,
  upsertPushSubscription,
} from "../repositories/push-subscription.repository";
import { getVapidPublicKey, getWebPush } from "../lib/web-push";
import type { PushSubscriptionInput } from "../schemas/push.schema";

/**
 * Notification types that also go out as a system notice. Everything else
 * (likes, follows, dictámenes) stays inbox-only on purpose.
 */
export const PUSH_ENABLED_TYPES: ReadonlySet<NotificationType> = new Set<NotificationType>([
  "MESSAGE_REQUEST_RECEIVED",
  "MESSAGE_REQUEST_ACCEPTED",
  "TEAM_REQUEST_RECEIVED",
  "TEAM_REQUEST_ACCEPTED",
  "TEAM_INVITE_RECEIVED",
  "ACTIVITY_ASSIGNED",
]);

const PUSH_TITLE: Partial<Record<NotificationType, string>> = {
  MESSAGE_REQUEST_RECEIVED: "Nueva solicitud de mensaje",
  MESSAGE_REQUEST_ACCEPTED: "Solicitud de mensaje aceptada",
  TEAM_REQUEST_RECEIVED: "Nueva solicitud de equipo",
  TEAM_REQUEST_ACCEPTED: "Solicitud de equipo aceptada",
  TEAM_INVITE_RECEIVED: "Nueva invitación",
  ACTIVITY_ASSIGNED: "Nueva actividad asignada",
};

/** Shape the Service Worker (frontend/src/sw.ts) expects. */
export interface PushPayload {
  title: string;
  body: string;
  /** Same-origin app path to open when the notice is tapped. */
  url: string;
  /** Notices with the same tag replace each other instead of stacking. */
  tag?: string;
  /** In-app notification row to mark as read when the notice is tapped. */
  notificationId?: number;
}

// A notice older than a day is no longer useful to deliver.
const PUSH_TTL_SECONDS = 24 * 60 * 60;

// Every push type here is something a person is waiting for (a message, a
// request, an assigned task). With "normal" urgency, Android's push service
// may hold the notice back while the phone is idle (Doze), so it only shows
// up once the app is opened; "high" wakes the device to deliver it.
const PUSH_URGENCY = "high" as const;

/**
 * Sends `payload` to every device the user registered. Never throws: push is
 * a best-effort extra on top of the in-app inbox. Subscriptions the push
 * service reports as gone (404/410) are deleted.
 */
export async function sendPushToUser(userId: number, payload: PushPayload): Promise<void> {
  try {
    const webpush = getWebPush();
    if (!webpush) return;

    const subscriptions = await listPushSubscriptionsForUser(userId);
    if (subscriptions.length === 0) return;

    const body = JSON.stringify(payload);
    await Promise.allSettled(
      subscriptions.map(async (subscription) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: subscription.endpoint,
              keys: { p256dh: subscription.p256dh, auth: subscription.auth },
            },
            body,
            { TTL: PUSH_TTL_SECONDS, urgency: PUSH_URGENCY },
          );
        } catch (error) {
          const statusCode = (error as { statusCode?: number }).statusCode;
          if (statusCode === 404 || statusCode === 410) {
            await deletePushSubscriptionByEndpoint(subscription.endpoint);
          } else {
            console.warn(`No se pudo enviar un aviso push (status ${statusCode ?? "?"}).`);
          }
        }
      }),
    );
  } catch (error) {
    console.warn("Fallo al enviar avisos push.", error);
  }
}

/** Pushes an in-app notification if its type is one we surface as a system notice. */
export function pushForNotification(notification: {
  id: number;
  userId: number;
  type: NotificationType;
  message: string;
  link: string;
}): Promise<void> {
  if (!PUSH_ENABLED_TYPES.has(notification.type)) return Promise.resolve();
  return sendPushToUser(notification.userId, {
    title: PUSH_TITLE[notification.type] ?? "Praxis",
    body: notification.message,
    url: notification.link,
    tag: `notification-${notification.id}`,
    notificationId: notification.id,
  });
}

export function getPublicKey() {
  return { publicKey: getVapidPublicKey() };
}

/** Devices (browsers) per user that keep receiving notices. */
export const MAX_PUSH_SUBSCRIPTIONS_PER_USER = 10;

export async function saveSubscription(
  userId: number,
  input: PushSubscriptionInput,
  userAgent?: string,
) {
  await upsertPushSubscription({
    userId,
    endpoint: input.endpoint,
    p256dh: input.keys.p256dh,
    auth: input.keys.auth,
    userAgent: userAgent?.slice(0, 255) ?? null,
  });
  await pruneOldPushSubscriptions(userId, MAX_PUSH_SUBSCRIPTIONS_PER_USER);
}

export async function removeSubscription(userId: number, endpoint: string) {
  await deletePushSubscriptionForUser(userId, endpoint);
}
