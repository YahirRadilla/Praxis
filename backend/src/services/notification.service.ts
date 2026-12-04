import type { NotificationType } from "@prisma/client";
import {
  countUnread,
  createNotification,
  listNotificationsForUser,
  markAllNotificationsRead,
  markNotificationRead,
} from "../repositories/notification.repository";
import { HttpError } from "../types/http-error";
import { pushForNotification } from "./push.service";

/**
 * Thin helper other services call right after the event they want surfaced
 * (a team request created, an activity assignee added, a Dictamen emitted,
 * ...). Inserts the in-app inbox row and, for the types listed in
 * `PUSH_ENABLED_TYPES`, also sends a system notice to the user's devices.
 * The push is not awaited and never throws, so a slow or failing push
 * service can't delay or break the action that triggered the notification.
 */
export async function notifyUser(
  userId: number,
  type: NotificationType,
  message: string,
  link: string,
) {
  const notification = await createNotification({ userId, type, message, link });
  void pushForNotification(notification);
  return notification;
}

export async function listNotifications(userId: number, unreadOnly?: boolean) {
  return listNotificationsForUser(userId, { unreadOnly });
}

export async function getUnreadCount(userId: number) {
  return countUnread(userId);
}

export async function markRead(id: number, userId: number) {
  const result = await markNotificationRead(id, userId);
  if (result.count === 0) {
    throw new HttpError(404, "Notificación no encontrada.");
  }
}

export async function markAllRead(userId: number) {
  await markAllNotificationsRead(userId);
}
