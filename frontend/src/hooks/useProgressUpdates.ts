import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createProgressUpdateRequest, listProgressUpdatesRequest, uploadFileRequest } from "../services/api";
import { useAuth } from "../context/AuthContext";

export function useProgressUpdates(projectId: number) {
  const { token, user } = useAuth();
  return useQuery({
    queryKey: ["progress-updates", projectId, user?.id ?? "anon"],
    queryFn: () => listProgressUpdatesRequest(projectId, token),
    enabled: Number.isFinite(projectId),
  });
}

export function useCreateProgressUpdate(projectId: number) {
  const { token } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      text: string;
      activityId?: number;
      postedToFeed?: boolean;
      evidence?: { type: "FILE" | "LINK"; url: string; fileName?: string }[];
    }) => createProgressUpdateRequest(token!, projectId, payload),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["progress-updates", projectId] }),
  });
}

export function useUploadFile() {
  const { token } = useAuth();
  return useMutation({
    mutationFn: (file: File) => uploadFileRequest(token!, file),
  });
}

export function useCreateFeedPost() {
  const { token } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (variables: {
      projectId: number;
      text: string;
      evidence?: { type: "FILE" | "LINK"; url: string; fileName?: string }[];
      clientRequestId?: string;
    }) =>
      createProgressUpdateRequest(token!, variables.projectId, {
        text: variables.text,
        postedToFeed: true,
        evidence: variables.evidence,
        clientRequestId: variables.clientRequestId,
      }),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ["feed"] });
      queryClient.invalidateQueries({ queryKey: ["progress-updates", variables.projectId] });
    },
  });
}
