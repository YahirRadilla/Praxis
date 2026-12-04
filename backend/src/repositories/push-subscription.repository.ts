import { prisma } from "./prisma-client";

export interface PushSubscriptionData {
  userId: number;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent?: string | null;
}

/**
 * Upsert by endpoint: a browser has a single endpoint, so if another account
 * enabled push on the same browser earlier, the row moves to the current user
 * (otherwise they would keep receiving the previous user's notices).
 */
export function upsertPushSubscription(data: PushSubscriptionData) {
  const { endpoint, ...rest } = data;
  return prisma.pushSubscription.upsert({
    where: { endpoint },
    create: { endpoint, ...rest },
    // Re-saving counts as recent use for pruneOldPushSubscriptions().
    update: { ...rest, createdAt: new Date() },
  });
}

/**
 * Keeps only the user's `keep` most recent subscriptions. Old browsers and
 * reinstalled apps leave rows behind that the push service may never report
 * as gone; this bounds how many rows (and sends per notice) one user has.
 */
export async function pruneOldPushSubscriptions(userId: number, keep: number) {
  const stale = await prisma.pushSubscription.findMany({
    where: { userId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: keep,
    select: { id: true },
  });
  if (stale.length === 0) return;
  await prisma.pushSubscription.deleteMany({ where: { id: { in: stale.map((row) => row.id) } } });
}

export function deletePushSubscriptionForUser(userId: number, endpoint: string) {
  return prisma.pushSubscription.deleteMany({ where: { userId, endpoint } });
}

export function deletePushSubscriptionByEndpoint(endpoint: string) {
  return prisma.pushSubscription.deleteMany({ where: { endpoint } });
}

export function listPushSubscriptionsForUser(userId: number) {
  return prisma.pushSubscription.findMany({ where: { userId } });
}
