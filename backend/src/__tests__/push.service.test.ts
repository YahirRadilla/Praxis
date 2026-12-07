import { beforeEach, describe, expect, it, vi } from "vitest";

import { pushForNotification, sendPushToUser } from "../services/push.service";

const {
  sendNotification,
  getWebPush,
  listPushSubscriptionsForUser,
  deletePushSubscriptionByEndpoint,
} = vi.hoisted(() => ({
  sendNotification: vi.fn(),
  getWebPush: vi.fn(),
  listPushSubscriptionsForUser: vi.fn(),
  deletePushSubscriptionByEndpoint: vi.fn(),
}));

vi.mock("../lib/web-push", () => ({
  getWebPush: () => getWebPush(),
  getVapidPublicKey: () => "test-public-key",
}));

vi.mock("../repositories/push-subscription.repository", () => ({
  listPushSubscriptionsForUser: (userId: number) => listPushSubscriptionsForUser(userId),
  deletePushSubscriptionByEndpoint: (endpoint: string) => deletePushSubscriptionByEndpoint(endpoint),
  deletePushSubscriptionForUser: vi.fn(),
  upsertPushSubscription: vi.fn(),
  pruneOldPushSubscriptions: vi.fn(),
}));

const subscription = (endpoint: string) => ({
  id: 1,
  userId: 7,
  endpoint,
  p256dh: "p256dh-key",
  auth: "auth-key",
  userAgent: null,
  createdAt: new Date(),
});

describe("push.service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getWebPush.mockReturnValue({ sendNotification });
    sendNotification.mockResolvedValue({ statusCode: 201 });
  });

  it("does nothing when VAPID keys are not configured", async () => {
    getWebPush.mockReturnValue(null);

    await sendPushToUser(7, { title: "t", body: "b", url: "/inicio" });

    expect(listPushSubscriptionsForUser).not.toHaveBeenCalled();
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("sends the payload to every device of the user", async () => {
    listPushSubscriptionsForUser.mockResolvedValue([
      subscription("https://push.example/a"),
      subscription("https://push.example/b"),
    ]);

    await sendPushToUser(7, { title: "Hola", body: "Mensaje", url: "/mensajes/3", tag: "x" });

    expect(sendNotification).toHaveBeenCalledTimes(2);
    const [target, body, options] = sendNotification.mock.calls[0];
    expect(options).toEqual({ TTL: 86400, urgency: "high" });
    expect(target).toEqual({
      endpoint: "https://push.example/a",
      keys: { p256dh: "p256dh-key", auth: "auth-key" },
    });
    expect(JSON.parse(body)).toEqual({ title: "Hola", body: "Mensaje", url: "/mensajes/3", tag: "x" });
  });

  it("deletes subscriptions the push service reports as gone, and never throws", async () => {
    listPushSubscriptionsForUser.mockResolvedValue([
      subscription("https://push.example/gone"),
      subscription("https://push.example/flaky"),
      subscription("https://push.example/ok"),
    ]);
    sendNotification
      .mockRejectedValueOnce(Object.assign(new Error("Gone"), { statusCode: 410 }))
      .mockRejectedValueOnce(Object.assign(new Error("Server error"), { statusCode: 500 }))
      .mockResolvedValueOnce({ statusCode: 201 });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await expect(sendPushToUser(7, { title: "t", body: "b", url: "/" })).resolves.toBeUndefined();

    expect(deletePushSubscriptionByEndpoint).toHaveBeenCalledTimes(1);
    expect(deletePushSubscriptionByEndpoint).toHaveBeenCalledWith("https://push.example/gone");
    warn.mockRestore();
  });

  it("only pushes the notification types meant for system notices", async () => {
    listPushSubscriptionsForUser.mockResolvedValue([subscription("https://push.example/a")]);
    const base = { id: 42, userId: 7, message: "m", link: "/proyectos/1/actividades/2" };

    await pushForNotification({ ...base, type: "POST_LIKED" });
    await pushForNotification({ ...base, type: "NEW_FOLLOWER" });
    expect(sendNotification).not.toHaveBeenCalled();

    await pushForNotification({ ...base, type: "ACTIVITY_ASSIGNED" });
    expect(sendNotification).toHaveBeenCalledTimes(1);
    expect(JSON.parse(sendNotification.mock.calls[0][1])).toEqual({
      title: "Nueva actividad asignada",
      body: "m",
      url: "/proyectos/1/actividades/2",
      tag: "notification-42",
      notificationId: 42,
    });
  });
});
