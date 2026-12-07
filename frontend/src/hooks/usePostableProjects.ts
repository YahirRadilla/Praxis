import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useMyProjects } from "./useProjects";
import { useOnlineStatus } from "./useOnlineStatus";
import {
  isOfflineDraftStorageAvailable,
  loadPostableProjects,
  savePostableProjects,
  type OfflinePostableProject,
} from "../services/offlineProgressDrafts";

interface PostableProjects {
  projects: OfflinePostableProject[] | undefined;
  /** True when the list comes from this device because the API wasn't reached. */
  fromDevice: boolean;
}

/**
 * Projects the signed-in person can post progress to (accepted member, not
 * archived — `viewer.canPost`). Each fresh list is saved on this device, and
 * when the API can't be reached (Praxis opened with no connection) the saved
 * copy is used, so an offline draft can still be written.
 */
export function usePostableProjects(): PostableProjects {
  const { user } = useAuth();
  const userId = user?.id;
  const { data: myProjects, isError } = useMyProjects();
  const isOnline = useOnlineStatus();
  const storageAvailable = isOfflineDraftStorageAvailable();

  const live = useMemo(
    () => myProjects?.filter((project) => project.viewer?.canPost).map(({ id, name }) => ({ id, name })),
    [myProjects],
  );
  // Only fall back to the saved copy when the API can't be reached, not while
  // the fresh list is still loading.
  const fallBackToSaved = !live && (!isOnline || isError);
  const [saved, setSaved] = useState<{ userId: number; projects: OfflinePostableProject[] } | null>(null);

  useEffect(() => {
    if (userId === undefined || !live || !storageAvailable) return;
    savePostableProjects(userId, live).catch(() => undefined);
  }, [userId, live, storageAvailable]);

  useEffect(() => {
    if (userId === undefined || !fallBackToSaved || !storageAvailable) return;
    let active = true;
    loadPostableProjects(userId).then(
      (projects) => {
        if (active && projects) setSaved({ userId, projects });
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [userId, fallBackToSaved, storageAvailable]);

  if (live) return { projects: live, fromDevice: false };
  // Never show another account's list, even for a render after switching.
  if (fallBackToSaved && saved && saved.userId === userId) return { projects: saved.projects, fromDevice: true };
  return { projects: undefined, fromDevice: false };
}
