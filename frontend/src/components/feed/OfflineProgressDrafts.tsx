import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useCreateFeedPost } from "../../hooks/useProgressUpdates";
import { useOnlineStatus } from "../../hooks/useOnlineStatus";
import { getErrorMessage } from "../../services/api";
import {
  deleteOfflineProgressDraft,
  isOfflineDraftStorageAvailable,
  listOfflineProgressDrafts,
  type OfflineProgressDraft,
} from "../../services/offlineProgressDrafts";
import ConfirmDialog from "../ConfirmDialog";

interface OfflineProgressDraftsProps {
  userId: number;
  projectId?: number;
  refreshKey?: number;
}

type DraftAction = { type: "publish" | "delete"; draft: OfflineProgressDraft };

function OfflineProgressDrafts({ userId, projectId, refreshKey = 0 }: OfflineProgressDraftsProps) {
  const [drafts, setDrafts] = useState<OfflineProgressDraft[]>([]);
  const [action, setAction] = useState<DraftAction | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const isOnline = useOnlineStatus();
  const createFeedPost = useCreateFeedPost();
  const storageAvailable = isOfflineDraftStorageAvailable();

  useEffect(() => {
    if (!storageAvailable) {
      setIsLoading(false);
      return;
    }

    let active = true;
    setIsLoading(true);
    listOfflineProgressDrafts(userId).then(
      (savedDrafts) => {
        if (active) {
          setDrafts(savedDrafts);
          setIsLoading(false);
        }
      },
      () => {
        if (active) {
          toast.error("No se pudieron cargar los borradores guardados en este dispositivo.");
          setIsLoading(false);
        }
      },
    );
    return () => {
      active = false;
    };
  }, [storageAvailable, userId, refreshKey]);

  const visibleDrafts = projectId
    ? drafts.filter((draft) => draft.projectId === projectId)
    : drafts;

  async function confirmAction() {
    if (!action) return;

    if (action.type === "delete") {
      try {
        await deleteOfflineProgressDraft(userId, action.draft.id);
        setDrafts((current) => current.filter((draft) => draft.id !== action.draft.id));
        toast.success("Borrador eliminado");
      } catch {
        toast.error("No se pudo eliminar el borrador guardado.");
      }
      setAction(null);
      return;
    }

    if (!isOnline) {
      toast.error("Conéctate a internet para publicar este borrador.");
      return;
    }

    const draft = action.draft;
    setAction(null);
    try {
      // The draft's id is the idempotency key: if the connection drops after
      // the server saved the post, publishing again returns that same post
      // instead of creating a duplicate.
      await createFeedPost.mutateAsync({
        projectId: draft.projectId,
        text: draft.text,
        clientRequestId: draft.id,
      });
    } catch (error) {
      toast.error(getErrorMessage(error, "No se pudo publicar el borrador."));
      return;
    }

    setDrafts((current) => current.filter((item) => item.id !== draft.id));
    try {
      await deleteOfflineProgressDraft(userId, draft.id);
      toast.success("Borrador publicado");
    } catch {
      toast.error("Se publicó, pero no se pudo borrar la copia local. Puedes eliminarla.");
    }
  }

  if (!storageAvailable || isLoading || visibleDrafts.length === 0) return null;

  return (
    <section className="flex flex-col gap-2 rounded-xl border border-rule bg-surface-ground p-3">
      <div>
        <h3 className="m-0 text-[13px] font-bold text-ink">Borradores guardados en este dispositivo</h3>
        <p className="m-0 mt-1 text-[11.5px] text-ink-faint">
          No se publican automáticamente. Revisa cada avance y confirma su publicación.
        </p>
        {!isOnline && (
          <p className="m-0 mt-1 text-[11.5px] font-semibold text-ink-soft">
            Sin conexión: podrás publicarlos cuando vuelva internet.
          </p>
        )}
      </div>
      {visibleDrafts.map((draft) => (
        <article key={draft.id} className="flex flex-col gap-2 rounded-lg border border-rule bg-paper p-3">
          <p className="m-0 text-[11.5px] font-semibold text-ink-soft">{draft.projectName}</p>
          <p className="m-0 whitespace-pre-wrap text-[12.5px] text-ink">{draft.text}</p>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setAction({ type: "delete", draft })}
              className="rounded-full px-3 py-1.5 text-[11.5px] font-semibold text-ink-soft hover:text-ink"
            >
              Eliminar
            </button>
            <button
              type="button"
              disabled={!isOnline || createFeedPost.isPending}
              onClick={() => setAction({ type: "publish", draft })}
              className="rounded-full bg-accent-primary px-3 py-1.5 text-[11.5px] font-bold text-white disabled:opacity-50"
            >
              Publicar borrador
            </button>
          </div>
        </article>
      ))}
      <ConfirmDialog
        open={action !== null}
        title={action?.type === "delete" ? "¿Eliminar este borrador?" : "¿Publicar este avance?"}
        description={
          action?.type === "delete"
            ? "Se quitará de este dispositivo."
            : "El avance se enviará al feed del proyecto. Esta acción requiere tu confirmación."
        }
        confirmLabel={action?.type === "delete" ? "Eliminar" : "Publicar"}
        danger={action?.type === "delete"}
        onConfirm={() => void confirmAction()}
        onClose={() => setAction(null)}
      />
    </section>
  );
}

export default OfflineProgressDrafts;
