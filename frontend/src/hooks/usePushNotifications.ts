import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import {
  disablePush,
  enablePush,
  getPushState,
  PushSetupError,
  syncPushSubscription,
  type PushState,
} from "../services/pushNotifications";

// One silent re-sync per page load is enough; avoids a POST every time the
// bell panel mounts.
let syncedThisSession = false;

export function usePushNotifications() {
  const { token } = useAuth();
  const [state, setState] = useState<PushState | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getPushState()
      .then((next) => {
        if (cancelled) return;
        setState(next);
        if (next === "enabled" && token && !syncedThisSession) {
          syncedThisSession = true;
          void syncPushSubscription(token);
        }
      })
      .catch(() => !cancelled && setState("unsupported"));
    return () => {
      cancelled = true;
    };
  }, [token]);

  const enable = useCallback(async () => {
    if (!token) return;
    setIsBusy(true);
    setError(null);
    try {
      setState(await enablePush(token));
    } catch (err) {
      setError(
        err instanceof PushSetupError
          ? err.message
          : "No se pudieron activar los avisos. Inténtalo de nuevo.",
      );
      setState(await getPushState().catch(() => "unsupported" as const));
    } finally {
      setIsBusy(false);
    }
  }, [token]);

  const disable = useCallback(async () => {
    setIsBusy(true);
    setError(null);
    try {
      setState(await disablePush(token));
    } catch {
      setError("No se pudieron desactivar los avisos. Inténtalo de nuevo.");
    } finally {
      setIsBusy(false);
    }
  }, [token]);

  return { state, isBusy, error, enable, disable };
}
