import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { WifiSlash } from "@phosphor-icons/react";
import { useAuth } from "../context/AuthContext";
import { useOnlineStatus } from "../hooks/useOnlineStatus";
import { isOfflineDraftStorageAvailable, listOfflineProgressDrafts } from "../services/offlineProgressDrafts";

export const RECONNECTED_TOAST_ID = "praxis-reconnected";

function draftsLabel(count: number): string {
  return count === 1 ? "Tienes 1 borrador sin publicar." : `Tienes ${count} borradores sin publicar.`;
}

/**
 * App-wide connection notice. While offline, a fixed strip explains that the
 * page may show saved content and that changes need internet (fixed, so it
 * never shifts the layout). When the connection returns, a toast says so and,
 * if this account has offline drafts, offers to review them — they are never
 * published automatically.
 */
function ConnectionStatus() {
  const isOnline = useOnlineStatus();
  const { user } = useAuth();
  const navigate = useNavigate();
  const wasOffline = useRef(!isOnline);
  const userId = user?.id;

  useEffect(() => {
    if (!isOnline) {
      wasOffline.current = true;
      toast.dismiss(RECONNECTED_TOAST_ID);
      return;
    }
    if (!wasOffline.current) return;
    wasOffline.current = false;

    const announce = (draftCount: number) => {
      if (draftCount === 0) {
        toast.success("Conexión recuperada", { id: RECONNECTED_TOAST_ID });
        return;
      }
      toast.success("Conexión recuperada", {
        id: RECONNECTED_TOAST_ID,
        description: `${draftsLabel(draftCount)} Revísalos antes de publicarlos.`,
        duration: 10_000,
        action: { label: "Revisar", onClick: () => navigate("/inicio") },
      });
    };

    if (userId === undefined || !isOfflineDraftStorageAvailable()) {
      announce(0);
      return;
    }
    listOfflineProgressDrafts(userId).then(
      (drafts) => announce(drafts.length),
      () => announce(0),
    );
  }, [isOnline, userId, navigate]);

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 z-50 flex justify-center px-4"
      style={{ bottom: "max(1rem, env(safe-area-inset-bottom))" }}
    >
      <p className="m-0 flex max-w-md items-center gap-2 rounded-full bg-ink px-4 py-2 text-[12.5px] font-semibold text-paper shadow-lg">
        <WifiSlash size={16} weight="bold" aria-hidden="true" className="shrink-0" />
        <span>Sin conexión. Puedes ver contenido guardado; los cambios necesitan internet.</span>
      </p>
    </div>
  );
}

export default ConnectionStatus;
