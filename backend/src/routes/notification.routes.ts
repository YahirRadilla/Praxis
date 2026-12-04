import { Router } from "express";
import { requireAuth } from "../middleware/auth.middleware";
import {
  getUnreadCountHandler,
  listNotificationsHandler,
  markAllNotificationsReadHandler,
  markNotificationReadHandler,
} from "../controllers/notification.controller";
import {
  deletePushSubscriptionHandler,
  getVapidPublicKeyHandler,
  savePushSubscriptionHandler,
} from "../controllers/push.controller";

export const notificationRoutes = Router();

notificationRoutes.get("/", requireAuth, listNotificationsHandler);
notificationRoutes.get("/unread-count", requireAuth, getUnreadCountHandler);
// Web Push (system notices). The public key is not secret: browsers need it
// to subscribe. Declared above `/:id/read` for clarity; methods differ anyway.
notificationRoutes.get("/push/vapid-public-key", getVapidPublicKeyHandler);
notificationRoutes.post("/push/subscriptions", requireAuth, savePushSubscriptionHandler);
notificationRoutes.delete("/push/subscriptions", requireAuth, deletePushSubscriptionHandler);
notificationRoutes.patch("/:id/read", requireAuth, markNotificationReadHandler);
notificationRoutes.post("/read-all", requireAuth, markAllNotificationsReadHandler);
