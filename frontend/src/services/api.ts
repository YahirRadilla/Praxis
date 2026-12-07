import type { AuthResponse, AuthUser, LoginPayload, RegisterPayload } from "../types/auth";
import type {
  Category,
  CreateProjectPayload,
  CreateProjectResourcePayload,
  Project,
  ProjectPersonRef,
  ProjectResource,
  SearchProjectsParams,
  Sdg,
} from "../types/project";
import type { ReceivedTeamRequest, TeamMember, TeamRequest } from "../types/team";
import type {
  Activity,
  ActivityAttachment,
  ActivityComment,
  ActivityDetail,
  ActivityLabel,
  ActivityPriority,
  ActivityStatus,
  ChecklistItem,
  ChecklistSection,
  FeedResult,
  FeedUpdate,
  MyActivity,
  ProgressUpdate,
} from "../types/activity";
import type { Challenge, CreateChallengePayload, ListChallengesParams } from "../types/challenge";
import type { Dictamen, DictamenVerdict } from "../types/dictamen";
import type { Notification } from "../types/notification";
import type {
  ConversationSummary,
  ConversationWithUser,
  MessagesUnreadCount,
  SendMessagePayload,
  SendMessageResponse,
} from "../types/conversation";
import type { ImpactStats } from "../types/impact";
import type { PublicUserProfile } from "../types/user";
import type {
  ClassGroup,
  ClassGroupMemberRow,
  ClassGroupResource,
  CreateClassGroupPayload,
  CreateClassGroupResourcePayload,
  UpdateClassGroupPayload,
} from "../types/class-group";
import { fetchWithPublicCache } from "./publicApiCache";

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:4000";

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly issues?: { path: string; message: string }[],
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function parseErrorResponse(res: Response): Promise<never> {
  const body = await res.json().catch(() => null);
  throw new ApiError(
    body?.message ?? `La API respondió ${res.status}`,
    res.status,
    body?.issues,
  );
}

export function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    return error.issues?.[0]?.message ?? error.message;
  }
  return fallback;
}

interface RequestOptions {
  method?: string;
  token?: string | null;
  body?: unknown;
  query?: Record<string, string | number | undefined>;
  publicCache?: boolean;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", token, body, query, publicCache = false } = options;

  const url = new URL(`${API_URL}${path}`);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== "") url.searchParams.set(key, String(value));
    }
  }

  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetchWithPublicCache(
    url.toString(),
    {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    },
    publicCache,
  );

  if (!res.ok) return parseErrorResponse(res);
  if (res.status === 204) return undefined as T;
  return res.json();
}

// With a session, detail screens are asked with the token (personal data
// included), which the public cache never stores. So that the same screens
// also open offline, the anonymous version of the same URL is fetched on the
// side and kept in the public cache; if the network fails, that copy is served
// instead (marked `offlineCopy` when it is an object, so the screen can hide
// personal actions). Only what any visitor could see is ever stored.
const ANONYMOUS_COPY_REFRESH_MS = 5 * 60 * 1000;
const anonymousCopyRefreshedAt = new Map<string, number>();

function refreshAnonymousCopy(path: string) {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;
  const now = Date.now();
  const last = anonymousCopyRefreshedAt.get(path);
  if (last !== undefined && now - last < ANONYMOUS_COPY_REFRESH_MS) return;
  anonymousCopyRefreshedAt.set(path, now);
  void request<unknown>(path, { publicCache: true }).catch(() => undefined);
}

async function requestWithAnonymousCopyInfo<T>(
  path: string,
  token?: string | null,
  /** Skip the side request for content a visitor can't see (e.g. private projects). */
  isPublic: (data: T) => boolean = () => true,
): Promise<{ data: T; offlineCopy: boolean }> {
  if (!token) return { data: await request<T>(path, { publicCache: true }), offlineCopy: false };

  try {
    const data = await request<T>(path, { token });
    if (isPublic(data)) refreshAnonymousCopy(path);
    return { data, offlineCopy: false };
  } catch (error) {
    // Only a failed connection falls back; the server's answers (401, 403,
    // 404…) are real and must reach the screen.
    if (!(error instanceof TypeError)) throw error;
    try {
      return { data: await request<T>(path, { publicCache: true }), offlineCopy: true };
    } catch {
      throw error;
    }
  }
}

/** Objects from the saved copy get `offlineCopy: true`; lists are returned as they are. */
async function requestWithAnonymousCopy<T>(
  path: string,
  token?: string | null,
  isPublic?: (data: T) => boolean,
): Promise<T> {
  const { data, offlineCopy } = await requestWithAnonymousCopyInfo<T>(path, token, isPublic);
  return offlineCopy && data !== null && typeof data === "object" && !Array.isArray(data)
    ? ({ ...data, offlineCopy: true } as T)
    : data;
}

export async function getHealth(): Promise<{ status: string }> {
  const res = await fetch(`${API_URL}/api/health`);
  if (!res.ok) {
    throw new Error(`API respondió ${res.status}`);
  }
  return res.json();
}

export function loginRequest(payload: LoginPayload) {
  return request<AuthResponse>("/api/auth/login", { method: "POST", body: payload });
}

export function registerRequest(payload: RegisterPayload) {
  return request<AuthResponse>("/api/auth/register", { method: "POST", body: payload });
}

export function verifyAccountWithGoogleRequest(token: string, idToken: string) {
  return request<AuthUser>("/api/auth/verify-google", { method: "POST", token, body: { idToken } });
}

export type UpdateProfilePayload = {
  name?: string;
  skills?: string[];
  interests?: string[];
  academicProgram?: string;
  semester?: number | null;
  cvUrl?: string | null;
};

export function updateProfileRequest(token: string, payload: UpdateProfilePayload) {
  return request<AuthUser>("/api/users/me", { method: "PATCH", token, body: payload });
}

export function listSdgsRequest() {
  return request<Sdg[]>("/api/sdgs", { publicCache: true });
}

export function listCategoriesRequest() {
  return request<Category[]>("/api/categories", { publicCache: true });
}

export function createProjectRequest(token: string, payload: CreateProjectPayload) {
  return request<Project>("/api/projects", { method: "POST", token, body: payload });
}

export function searchProjectsRequest(params: SearchProjectsParams) {
  return request<Project[]>("/api/projects", {
    publicCache: true,
    query: {
      q: params.q,
      sdgIds: params.sdgIds?.length ? params.sdgIds.join(",") : undefined,
      categoryIds: params.categoryIds?.length ? params.categoryIds.join(",") : undefined,
    },
  });
}

export function getProjectRequest(id: number, token?: string | null) {
  return requestWithAnonymousCopy<Project>(
    `/api/projects/${id}`,
    token,
    (project) => project.visibility === "PUBLIC",
  );
}

export function getImpactRequest() {
  return request<ImpactStats>("/api/impact");
}

// `teacherId`/`organizationId` are never accepted here (plan §2 decision #6):
// the backend's `PATCH /projects/:id` is `.strict()` and 400s on them. The
// only way to link an evaluator is accepting an EVALUATOR `TeamRequest`
// (WU-05/WU-08). `evaluatorInviteIds` is create-only, so it's omitted too.
export type UpdateProjectPayload = Partial<
  Omit<CreateProjectPayload, "evaluatorInviteIds" | "challengeId">
> & {
  challengeId?: number | null;
  extendedInfo?: string | null;
  bannerUrl?: string | null;
};

export function updateProjectRequest(token: string, id: number, payload: UpdateProjectPayload) {
  return request<Project>(`/api/projects/${id}`, { method: "PATCH", token, body: payload });
}

export function archiveProjectRequest(token: string, id: number) {
  return request<Project>(`/api/projects/${id}/archive`, { method: "POST", token });
}

export function unarchiveProjectRequest(token: string, id: number) {
  return request<Project>(`/api/projects/${id}/unarchive`, { method: "POST", token });
}

export function requestToJoinRequest(token: string, projectId: number, message?: string) {
  return request<TeamRequest>(`/api/projects/${projectId}/team-requests`, {
    method: "POST",
    token,
    body: { message },
  });
}

export function listPendingRequestsRequest(token: string, projectId: number) {
  return request<TeamRequest[]>(`/api/projects/${projectId}/team-requests`, { token });
}

export function inviteToTeamRequest(
  token: string,
  projectId: number,
  userId: number,
  purpose?: "MEMBER" | "EVALUATOR",
) {
  return request<TeamRequest>(`/api/projects/${projectId}/team-requests/invite`, {
    method: "POST",
    token,
    body: { userId, purpose },
  });
}

export function respondToRequestRequest(
  token: string,
  requestId: number,
  status: "ACCEPTED" | "REJECTED",
) {
  return request<TeamRequest>(`/api/team-requests/${requestId}`, {
    method: "PATCH",
    token,
    body: { status },
  });
}

export function listTeamRequest(projectId: number, token?: string | null) {
  return requestWithAnonymousCopy<TeamMember[]>(`/api/projects/${projectId}/team`, token);
}

export function leaveTeamRequest(token: string, projectId: number) {
  return request<{ success: boolean }>(`/api/projects/${projectId}/team/me`, {
    method: "DELETE",
    token,
  });
}

export function removeTeamMemberRequest(token: string, projectId: number, userId: number) {
  return request<{ success: boolean }>(`/api/projects/${projectId}/team/${userId}`, {
    method: "DELETE",
    token,
  });
}

export function createActivityRequest(
  token: string,
  projectId: number,
  payload: {
    title: string;
    description?: string;
    dueDate: string;
    priority?: ActivityPriority;
    status?: ActivityStatus;
    assigneeIds?: number[];
    labelIds?: number[];
  },
) {
  return request<Activity>(`/api/projects/${projectId}/activities`, {
    method: "POST",
    token,
    body: payload,
  });
}

export function listActivitiesRequest(projectId: number, token?: string | null) {
  return request<Activity[]>(`/api/projects/${projectId}/activities`, { token });
}

export function listMyActivitiesRequest(
  token: string,
  filters: { status?: ActivityStatus; projectId?: number } = {},
) {
  return request<MyActivity[]>("/api/users/me/activities", {
    token,
    query: { status: filters.status, projectId: filters.projectId },
  });
}

export function moveActivityRequest(
  token: string,
  projectId: number,
  activityId: number,
  payload: { status: ActivityStatus; position: number },
) {
  return request<Activity>(`/api/projects/${projectId}/activities/${activityId}/move`, {
    method: "POST",
    token,
    body: payload,
  });
}

export function deleteActivityRequest(token: string, projectId: number, activityId: number) {
  return request<void>(`/api/projects/${projectId}/activities/${activityId}`, {
    method: "DELETE",
    token,
  });
}

export function getActivityDetailRequest(
  projectId: number,
  activityId: number,
  token?: string | null,
) {
  return request<ActivityDetail>(`/api/projects/${projectId}/activities/${activityId}`, { token });
}

export interface UpdateActivityPayload {
  title?: string;
  description?: string;
  dueDate?: string;
  priority?: ActivityPriority;
  assigneeIds?: number[];
  labelIds?: number[];
}

export function updateActivityRequest(
  token: string,
  projectId: number,
  activityId: number,
  payload: UpdateActivityPayload,
) {
  return request<Activity>(`/api/projects/${projectId}/activities/${activityId}`, {
    method: "PATCH",
    token,
    body: payload,
  });
}

// --- Checklist sections -----------------------------------------------------

export function createChecklistSectionRequest(
  token: string,
  projectId: number,
  activityId: number,
  payload: { name: string },
) {
  return request<ChecklistSection>(
    `/api/projects/${projectId}/activities/${activityId}/checklist-sections`,
    { method: "POST", token, body: payload },
  );
}

export function updateChecklistSectionRequest(
  token: string,
  projectId: number,
  activityId: number,
  sectionId: number,
  payload: { name?: string; position?: number },
) {
  return request<ChecklistSection>(
    `/api/projects/${projectId}/activities/${activityId}/checklist-sections/${sectionId}`,
    { method: "PATCH", token, body: payload },
  );
}

export function deleteChecklistSectionRequest(
  token: string,
  projectId: number,
  activityId: number,
  sectionId: number,
) {
  return request<void>(
    `/api/projects/${projectId}/activities/${activityId}/checklist-sections/${sectionId}`,
    { method: "DELETE", token },
  );
}

// --- Checklist items ---------------------------------------------------------

export function createChecklistItemRequest(
  token: string,
  projectId: number,
  activityId: number,
  payload: { text: string; note?: string; sectionId?: number },
) {
  return request<ChecklistItem>(
    `/api/projects/${projectId}/activities/${activityId}/checklist-items`,
    { method: "POST", token, body: payload },
  );
}

export function updateChecklistItemRequest(
  token: string,
  projectId: number,
  activityId: number,
  itemId: number,
  payload: { text?: string; note?: string; sectionId?: number | null; done?: boolean; position?: number },
) {
  return request<ChecklistItem>(
    `/api/projects/${projectId}/activities/${activityId}/checklist-items/${itemId}`,
    { method: "PATCH", token, body: payload },
  );
}

export function deleteChecklistItemRequest(
  token: string,
  projectId: number,
  activityId: number,
  itemId: number,
) {
  return request<void>(
    `/api/projects/${projectId}/activities/${activityId}/checklist-items/${itemId}`,
    { method: "DELETE", token },
  );
}

// --- Comments -----------------------------------------------------------------

export function createActivityCommentRequest(
  token: string,
  projectId: number,
  activityId: number,
  payload: { text: string },
) {
  return request<ActivityComment>(`/api/projects/${projectId}/activities/${activityId}/comments`, {
    method: "POST",
    token,
    body: payload,
  });
}

export function deleteActivityCommentRequest(
  token: string,
  projectId: number,
  activityId: number,
  commentId: number,
) {
  return request<void>(
    `/api/projects/${projectId}/activities/${activityId}/comments/${commentId}`,
    { method: "DELETE", token },
  );
}

// --- Attachments ---------------------------------------------------------------

export function createActivityAttachmentRequest(
  token: string,
  projectId: number,
  activityId: number,
  payload: { url: string; fileName: string; mimeType: string; sizeBytes: number },
) {
  return request<ActivityAttachment>(
    `/api/projects/${projectId}/activities/${activityId}/attachments`,
    { method: "POST", token, body: payload },
  );
}

export function deleteActivityAttachmentRequest(
  token: string,
  projectId: number,
  activityId: number,
  attachmentId: number,
) {
  return request<void>(
    `/api/projects/${projectId}/activities/${activityId}/attachments/${attachmentId}`,
    { method: "DELETE", token },
  );
}

// --- Project resources (Anexos) -------------------------------------------------

export function createProjectResourceRequest(
  token: string,
  projectId: number,
  payload: CreateProjectResourcePayload,
) {
  return request<ProjectResource>(`/api/projects/${projectId}/resources`, {
    method: "POST",
    token,
    body: payload,
  });
}

export function listProjectResourcesRequest(projectId: number, token?: string | null) {
  return requestWithAnonymousCopy<ProjectResource[]>(`/api/projects/${projectId}/resources`, token);
}

export function deleteProjectResourceRequest(token: string, projectId: number, resourceId: number) {
  return request<void>(`/api/projects/${projectId}/resources/${resourceId}`, {
    method: "DELETE",
    token,
  });
}

// --- Labels --------------------------------------------------------------------

export function listLabelsRequest(projectId: number, token?: string | null) {
  return request<ActivityLabel[]>(`/api/projects/${projectId}/labels`, { token });
}

export function createLabelRequest(
  token: string,
  projectId: number,
  payload: { name: string; colorHex: string },
) {
  return request<ActivityLabel>(`/api/projects/${projectId}/labels`, {
    method: "POST",
    token,
    body: payload,
  });
}

export function createProgressUpdateRequest(
  token: string,
  projectId: number,
  payload: {
    text: string;
    activityId?: number;
    postedToFeed?: boolean;
    evidence?: { type: "FILE" | "LINK"; url: string; fileName?: string }[];
    /** Idempotency key: retrying with the same UUID never creates a duplicate. */
    clientRequestId?: string;
  },
) {
  return request<ProgressUpdate>(`/api/projects/${projectId}/progress-updates`, {
    method: "POST",
    token,
    body: payload,
  });
}

export function listProgressUpdatesRequest(projectId: number, token?: string | null) {
  return requestWithAnonymousCopy<ProgressUpdate[]>(
    `/api/projects/${projectId}/progress-updates`,
    token,
  );
}

export async function uploadFileRequest(
  token: string,
  file: File,
): Promise<{ url: string; fileName: string; mimeType: string; sizeBytes: number }> {
  const formData = new FormData();
  formData.append("file", file);

  const res = await fetch(`${API_URL}/api/uploads`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
  });

  if (!res.ok) return parseErrorResponse(res);
  return res.json();
}

// The feed is a list, so the "saved copy" flag travels next to it. Signed in,
// it is asked with the token (own likes included) and the public feed is kept
// on the side for offline use; see `requestWithAnonymousCopyInfo`.
export async function listFeedRequest(
  params: { categoryId?: number } = {},
  token?: string | null,
): Promise<FeedResult> {
  const query = params.categoryId !== undefined ? `?categoryId=${params.categoryId}` : "";
  const { data, offlineCopy } = await requestWithAnonymousCopyInfo<FeedUpdate[]>(`/api/feed${query}`, token);
  return { updates: data, offlineCopy };
}

export function likePostRequest(token: string, updateId: number) {
  return request<{ liked: true }>(`/api/feed/${updateId}/like`, { method: "POST", token });
}

export function unlikePostRequest(token: string, updateId: number) {
  return request<{ liked: false }>(`/api/feed/${updateId}/like`, { method: "DELETE", token });
}

export function getPublicProfileRequest(id: number, token?: string | null) {
  return requestWithAnonymousCopy<PublicUserProfile>(`/api/users/${id}`, token);
}

export function listUserPublicProjectsRequest(id: number) {
  return request<Project[]>(`/api/users/${id}/projects`, { publicCache: true });
}

export function followUserRequest(token: string, id: number) {
  return request<{ following: true }>(`/api/users/${id}/follow`, { method: "POST", token });
}

export function unfollowUserRequest(token: string, id: number) {
  return request<{ following: false }>(`/api/users/${id}/follow`, { method: "DELETE", token });
}

export function listMyProjectsRequest(token: string) {
  return request<Project[]>("/api/projects/mine", { token });
}

export function listSavedProjectsRequest(token: string) {
  return request<Project[]>("/api/projects/saved", { token });
}

export function saveProjectRequest(token: string, projectId: number) {
  return request<{ saved: boolean }>(`/api/projects/${projectId}/save`, { method: "POST", token });
}

export function unsaveProjectRequest(token: string, projectId: number) {
  return request<{ saved: boolean }>(`/api/projects/${projectId}/save`, { method: "DELETE", token });
}

export function listReceivedRequestsRequest(token: string) {
  return request<ReceivedTeamRequest[]>("/api/team-requests/received", { token });
}

export function listReceivedInvitesRequest(token: string) {
  return request<ReceivedTeamRequest[]>("/api/team-invites/received", { token });
}

export function searchUsersRequest(token: string, params: { accountType?: string; q?: string }) {
  return request<ProjectPersonRef[]>("/api/users", { token, query: params });
}

export function createChallengeRequest(token: string, payload: CreateChallengePayload) {
  return request<Challenge>("/api/challenges", { method: "POST", token, body: payload });
}

export function listChallengesRequest(params: ListChallengesParams = {}) {
  return request<Challenge[]>("/api/challenges", {
    publicCache: true,
    query: {
      q: params.q,
      sdgIds: params.sdgIds?.length ? params.sdgIds.join(",") : undefined,
      categoryIds: params.categoryIds?.length ? params.categoryIds.join(",") : undefined,
    },
  });
}

export function getChallengeRequest(id: number) {
  return request<Challenge>(`/api/challenges/${id}`, { publicCache: true });
}

export function updateChallengeRequest(
  token: string,
  id: number,
  payload: { bannerUrl: string | null },
) {
  return request<Challenge>(`/api/challenges/${id}`, { method: "PATCH", token, body: payload });
}

// --- Class groups (Grupos de clase) --------------------------------------------

export function createClassGroupRequest(token: string, payload: CreateClassGroupPayload) {
  return request<ClassGroup>("/api/class-groups", { method: "POST", token, body: payload });
}

export function updateClassGroupRequest(token: string, id: number, payload: UpdateClassGroupPayload) {
  return request<ClassGroup>(`/api/class-groups/${id}`, { method: "PATCH", token, body: payload });
}

export function getClassGroupRequest(id: number, token?: string | null) {
  return requestWithAnonymousCopy<ClassGroup>(`/api/class-groups/${id}`, token);
}

export function listMyClassGroupsRequest(token: string) {
  return request<ClassGroup[]>("/api/class-groups/mine", { token });
}

// Public search (preview tier, viewer-independent) — mirrors
// `searchProjectsRequest`/`listChallengesRequest`. The backend route takes
// no auth middleware at all, so `token` is accepted only for call-site
// consistency with the other tiered-read requests; it's never read, and it
// is not sent: a request with Authorization would skip the public cache, and
// the list wouldn't open offline for a signed-in person.
export function searchClassGroupsRequest(q?: string, _token?: string | null) {
  return request<ClassGroup[]>("/api/class-groups", { query: { q }, publicCache: true });
}

export function listJoinedClassGroupsRequest(token: string) {
  return request<ClassGroup[]>("/api/class-groups/joined", { token });
}

export function joinClassGroupRequest(id: number, token: string) {
  return request<{ classGroupId: number; userId: number; joinedAt: string }>(
    `/api/class-groups/${id}/members`,
    { method: "POST", token },
  );
}

export function leaveClassGroupRequest(id: number, token: string) {
  return request<{ success: boolean }>(`/api/class-groups/${id}/members/me`, {
    method: "DELETE",
    token,
  });
}

export function listClassGroupMembersRequest(id: number, token: string) {
  return request<ClassGroupMemberRow[]>(`/api/class-groups/${id}/members`, { token });
}

export function removeClassGroupMemberRequest(id: number, userId: number, token: string) {
  return request<{ success: boolean }>(`/api/class-groups/${id}/members/${userId}`, {
    method: "DELETE",
    token,
  });
}

export function addClassGroupResourceRequest(
  token: string,
  classGroupId: number,
  payload: CreateClassGroupResourcePayload,
) {
  return request<ClassGroupResource>(`/api/class-groups/${classGroupId}/resources`, {
    method: "POST",
    token,
    body: payload,
  });
}

export function deleteClassGroupResourceRequest(
  token: string,
  classGroupId: number,
  resourceId: number,
) {
  return request<void>(`/api/class-groups/${classGroupId}/resources/${resourceId}`, {
    method: "DELETE",
    token,
  });
}

export function createDictamenRequest(
  token: string,
  projectId: number,
  payload: { verdict: DictamenVerdict; comment: string },
) {
  return request<Dictamen>(`/api/projects/${projectId}/dictamenes`, {
    method: "POST",
    token,
    body: payload,
  });
}

export function listDictamenesRequest(projectId: number, token?: string | null) {
  return request<Dictamen[]>(`/api/projects/${projectId}/dictamenes`, { token });
}

// --- Notifications -------------------------------------------------------------

export function listNotificationsRequest(token: string, params: { unreadOnly?: boolean } = {}) {
  return request<Notification[]>("/api/notifications", {
    token,
    query: { unreadOnly: params.unreadOnly ? "true" : undefined },
  });
}

export function getUnreadCountRequest(token: string) {
  return request<{ count: number }>("/api/notifications/unread-count", { token });
}

export function markNotificationReadRequest(token: string, id: number) {
  return request<void>(`/api/notifications/${id}/read`, { method: "PATCH", token });
}

export function markAllNotificationsReadRequest(token: string) {
  return request<void>("/api/notifications/read-all", { method: "POST", token });
}

// --- Web Push ------------------------------------------------------------------

export function getVapidPublicKeyRequest() {
  return request<{ publicKey: string | null }>("/api/notifications/push/vapid-public-key");
}

export function savePushSubscriptionRequest(token: string, subscription: PushSubscriptionJSON) {
  return request<{ ok: true }>("/api/notifications/push/subscriptions", {
    method: "POST",
    token,
    body: subscription,
  });
}

export function deletePushSubscriptionRequest(token: string, endpoint: string) {
  return request<void>("/api/notifications/push/subscriptions", {
    method: "DELETE",
    token,
    body: { endpoint },
  });
}

// --- Conversations ---------------------------------------------------------

export function listConversationsRequest(token: string, box: "inbox" | "requests" = "inbox") {
  return request<ConversationSummary[]>("/api/conversations", { token, query: { box } });
}

export function getMessagesUnreadCountRequest(token: string) {
  return request<MessagesUnreadCount>("/api/conversations/unread-count", { token });
}

export function getConversationWithUserRequest(token: string, userId: number) {
  return request<ConversationWithUser>(`/api/conversations/with/${userId}`, { token });
}

export function sendMessageRequest(token: string, payload: SendMessagePayload) {
  return request<SendMessageResponse>("/api/conversations/messages", {
    method: "POST",
    token,
    body: payload,
  });
}

export function respondConversationRequest(
  token: string,
  id: number,
  status: "ACCEPTED" | "REJECTED",
) {
  return request<ConversationSummary>(`/api/conversations/${id}`, {
    method: "PATCH",
    token,
    body: { status },
  });
}

export function markConversationReadRequest(token: string, id: number) {
  return request<void>(`/api/conversations/${id}/read`, { method: "POST", token });
}
