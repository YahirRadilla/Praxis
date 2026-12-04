import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../context/AuthContext";
import { markNotificationReadRequest } from "../services/api";
import {
  isPushNavigateMessage,
  PUSH_NOTIFICATION_QUERY_PARAM,
  PUSH_RECEIVED_MESSAGE,
} from "../services/pushMessages";

/**
 * Bridges the Service Worker and the router (renders nothing):
 * - A tapped notice while Praxis is open: the SW posts the target path and
 *   we navigate client-side.
 * - A tapped notice that opened a new window: the path carries
 *   `?pushNotification=<id>`, which we consume and strip.
 * In both cases the matching in-app notification is marked read (the SW
 * can't: the auth token lives in localStorage).
 */
function PushNavigationListener() {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { token } = useAuth();

  useEffect(() => {
    function refreshBadges() {
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
    }

    function markRead(notificationId: number | undefined) {
      if (!token || notificationId === undefined || !Number.isInteger(notificationId)) return;
      markNotificationReadRequest(token, notificationId)
        .catch(() => undefined)
        .finally(refreshBadges);
    }

    function handleMessage(event: MessageEvent) {
      if (event.data?.type === PUSH_RECEIVED_MESSAGE) {
        refreshBadges();
        return;
      }
      if (!isPushNavigateMessage(event.data)) return;
      markRead(event.data.notificationId);
      navigate(event.data.url);
    }

    const container = typeof navigator !== "undefined" ? navigator.serviceWorker : undefined;
    container?.addEventListener("message", handleMessage);

    const params = new URLSearchParams(location.search);
    const fromPush = params.get(PUSH_NOTIFICATION_QUERY_PARAM);
    if (fromPush !== null) {
      markRead(Number(fromPush));
      params.delete(PUSH_NOTIFICATION_QUERY_PARAM);
      const search = params.toString();
      navigate({ pathname: location.pathname, search: search ? `?${search}` : "" }, { replace: true });
    }

    return () => container?.removeEventListener("message", handleMessage);
  }, [location.pathname, location.search, navigate, queryClient, token]);

  return null;
}

export default PushNavigationListener;
