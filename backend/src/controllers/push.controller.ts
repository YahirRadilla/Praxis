import type { Request, Response, NextFunction } from "express";
import { deletePushSubscriptionSchema, pushSubscriptionSchema } from "../schemas/push.schema";
import * as pushService from "../services/push.service";

export function getVapidPublicKeyHandler(_req: Request, res: Response) {
  res.status(200).json(pushService.getPublicKey());
}

export async function savePushSubscriptionHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const input = pushSubscriptionSchema.parse(req.body);
    await pushService.saveSubscription(req.user!.sub, input, req.get("user-agent"));
    res.status(201).json({ ok: true });
  } catch (error) {
    next(error);
  }
}

export async function deletePushSubscriptionHandler(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { endpoint } = deletePushSubscriptionSchema.parse(req.body);
    await pushService.removeSubscription(req.user!.sub, endpoint);
    res.status(204).send();
  } catch (error) {
    next(error);
  }
}
