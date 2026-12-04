import { describe, expect, it } from "vitest";
import { app, prisma, registerUser, request } from "./helpers";
import { isAllowedPushEndpoint } from "../schemas/push.schema";
import { MAX_PUSH_SUBSCRIPTIONS_PER_USER } from "../services/push.service";

const subscriptionBody = (endpoint: string) => ({
  endpoint,
  keys: { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth: "tBHItJI5svbpez7KI4CCXg" },
});

describe("push subscriptions", () => {
  it("exposes the VAPID public key without auth (null when push is not configured)", async () => {
    const res = await request(app).get("/api/notifications/push/vapid-public-key");

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty("publicKey");
  });

  it("requires auth to save or delete a subscription", async () => {
    const endpoint = "https://fcm.googleapis.com/fcm/send/no-auth";

    const save = await request(app).post("/api/notifications/push/subscriptions").send(subscriptionBody(endpoint));
    const remove = await request(app).delete("/api/notifications/push/subscriptions").send({ endpoint });

    expect(save.status).toBe(401);
    expect(remove.status).toBe(401);
  });

  it("rejects malformed subscriptions", async () => {
    const user = await registerUser("STUDENT", "Push Invalid");

    const res = await request(app)
      .post("/api/notifications/push/subscriptions")
      .set("Authorization", `Bearer ${user.token}`)
      .send({ endpoint: "http://insecure.example/x", keys: { p256dh: "", auth: "a" } });

    expect(res.status).toBe(400);
  });

  it("saves a subscription, is idempotent, and deletes it", async () => {
    const user = await registerUser("STUDENT", "Push Save");
    const endpoint = `https://fcm.googleapis.com/fcm/send/save-${Date.now()}`;

    for (let i = 0; i < 2; i += 1) {
      const res = await request(app)
        .post("/api/notifications/push/subscriptions")
        .set("Authorization", `Bearer ${user.token}`)
        .send(subscriptionBody(endpoint));
      expect(res.status).toBe(201);
    }
    expect(await prisma.pushSubscription.count({ where: { endpoint } })).toBe(1);

    const remove = await request(app)
      .delete("/api/notifications/push/subscriptions")
      .set("Authorization", `Bearer ${user.token}`)
      .send({ endpoint });

    expect(remove.status).toBe(204);
    expect(await prisma.pushSubscription.count({ where: { endpoint } })).toBe(0);
  });

  it("moves a browser's subscription to the user who enabled push last", async () => {
    const first = await registerUser("STUDENT", "Push First");
    const second = await registerUser("TEACHER", "Push Second");
    const endpoint = `https://fcm.googleapis.com/fcm/send/shared-${Date.now()}`;

    await request(app)
      .post("/api/notifications/push/subscriptions")
      .set("Authorization", `Bearer ${first.token}`)
      .send(subscriptionBody(endpoint));
    await request(app)
      .post("/api/notifications/push/subscriptions")
      .set("Authorization", `Bearer ${second.token}`)
      .send(subscriptionBody(endpoint));

    const rows = await prisma.pushSubscription.findMany({ where: { endpoint } });
    expect(rows).toHaveLength(1);
    expect(rows[0].userId).toBe(second.user.id);
  });

  it("does not let a user delete another user's subscription", async () => {
    const owner = await registerUser("STUDENT", "Push Owner");
    const other = await registerUser("STUDENT", "Push Other");
    const endpoint = `https://fcm.googleapis.com/fcm/send/owned-${Date.now()}`;

    await request(app)
      .post("/api/notifications/push/subscriptions")
      .set("Authorization", `Bearer ${owner.token}`)
      .send(subscriptionBody(endpoint));
    await request(app)
      .delete("/api/notifications/push/subscriptions")
      .set("Authorization", `Bearer ${other.token}`)
      .send({ endpoint });

    expect(await prisma.pushSubscription.count({ where: { endpoint } })).toBe(1);
  });

  it("rejects endpoints outside the known push services (SSRF guard)", async () => {
    const user = await registerUser("STUDENT", "Push Ssrf");

    for (const endpoint of [
      "https://internal.example/hook",
      "https://169.254.169.254/latest/meta-data",
      "https://fcm.googleapis.com.evil.example/x",
      "https://fcm.googleapis.com:8443/fcm/send/x",
    ]) {
      const res = await request(app)
        .post("/api/notifications/push/subscriptions")
        .set("Authorization", `Bearer ${user.token}`)
        .send(subscriptionBody(endpoint));
      expect(res.status, endpoint).toBe(400);
    }
    expect(await prisma.pushSubscription.count({ where: { userId: user.user.id } })).toBe(0);
  });

  it("recognizes the push services of Chrome, Firefox, Edge and Safari", () => {
    expect(isAllowedPushEndpoint("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
    expect(isAllowedPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/abc")).toBe(true);
    expect(isAllowedPushEndpoint("https://wns2-bn3p.notify.windows.com/w/?token=abc")).toBe(true);
    expect(isAllowedPushEndpoint("https://web.push.apple.com/abc")).toBe(true);
    expect(isAllowedPushEndpoint("http://fcm.googleapis.com/fcm/send/abc")).toBe(false);
    expect(isAllowedPushEndpoint("https://user:pw@fcm.googleapis.com/x")).toBe(false);
    expect(isAllowedPushEndpoint("https://evilnotify.windows.com/x")).toBe(false);
  });

  it(`keeps at most ${MAX_PUSH_SUBSCRIPTIONS_PER_USER} devices per user, dropping the oldest`, async () => {
    const user = await registerUser("STUDENT", "Push Cap");
    const prefix = `https://fcm.googleapis.com/fcm/send/cap-${Date.now()}-`;

    for (let i = 0; i <= MAX_PUSH_SUBSCRIPTIONS_PER_USER; i += 1) {
      const res = await request(app)
        .post("/api/notifications/push/subscriptions")
        .set("Authorization", `Bearer ${user.token}`)
        .send(subscriptionBody(`${prefix}${i}`));
      expect(res.status).toBe(201);
    }

    const rows = await prisma.pushSubscription.findMany({ where: { userId: user.user.id } });
    expect(rows).toHaveLength(MAX_PUSH_SUBSCRIPTIONS_PER_USER);
    expect(rows.map((row) => row.endpoint)).not.toContain(`${prefix}0`);
  });
});
