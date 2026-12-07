import {
  createProgressUpdate,
  findProgressUpdateByClientRequestId,
  listFeedUpdates,
  listProgressUpdatesByProject,
} from "../repositories/progress-update.repository";
import { findProjectById } from "../repositories/project.repository";
import { findActivityById } from "../repositories/activity.repository";
import { isProjectMember } from "./team-request.service";
import { assertProjectNotArchived, assertProjectReadable } from "./project.service";
import { HttpError } from "../types/http-error";
import type { CreateProgressUpdateInput } from "../schemas/progress-update.schema";

/** Prisma's error shape for a unique-constraint violation (code P2002). */
function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "P2002"
  );
}

/**
 * An update this author already created with the same idempotency key. It is
 * returned as is (no new row), so a publish retried after a lost response
 * doesn't duplicate the post. Reusing the key for another project is a client
 * bug, reported as 409.
 */
async function findReplayedUpdate(projectId: number, userId: number, clientRequestId?: string) {
  if (!clientRequestId) return null;
  const existing = await findProgressUpdateByClientRequestId(userId, clientRequestId);
  if (existing && existing.projectId !== projectId) {
    throw new HttpError(409, "Este identificador de solicitud ya se usó en otro proyecto.");
  }
  return existing;
}

/**
 * Creates a progress update. With `clientRequestId`, a repeated request
 * returns the update the first one created and `created: false`.
 */
export async function addProgressUpdate(
  projectId: number,
  userId: number,
  input: CreateProgressUpdateInput,
) {
  // Checked before the membership rules: the update already exists, so a
  // retry must confirm it even if the author's access changed meanwhile.
  const replayed = await findReplayedUpdate(projectId, userId, input.clientRequestId);
  if (replayed) return { update: replayed, created: false };

  const project = await findProjectById(projectId);
  if (!project) {
    throw new HttpError(404, "Proyecto no encontrado.");
  }

  const member = await isProjectMember(projectId, userId);
  if (!member) {
    throw new HttpError(403, "Solo los integrantes del proyecto pueden registrar avances.");
  }

  assertProjectNotArchived(project);

  if (input.activityId !== undefined) {
    const activity = await findActivityById(input.activityId);
    if (!activity || activity.projectId !== projectId) {
      throw new HttpError(400, "La actividad indicada no pertenece a este proyecto.");
    }
  }

  try {
    const update = await createProgressUpdate({ projectId, authorId: userId, ...input });
    return { update, created: true };
  } catch (error) {
    // Two requests with the same key at once: the unique index lets only one
    // insert through; the other returns that row.
    if (isUniqueConstraintError(error) && input.clientRequestId) {
      const existing = await findReplayedUpdate(projectId, userId, input.clientRequestId);
      if (existing) return { update: existing, created: false };
    }
    throw error;
  }
}

export async function listProgressUpdates(projectId: number, requesterId?: number) {
  const project = await findProjectById(projectId);
  if (!project) {
    throw new HttpError(404, "Proyecto no encontrado.");
  }
  await assertProjectReadable(project, requesterId);

  return listProgressUpdatesByProject(projectId);
}

export async function listFeed(categoryId?: number, viewerId?: number) {
  const updates = await listFeedUpdates({ categoryId }, viewerId);
  return updates.map(({ likes, _count, ...rest }) => ({
    ...rest,
    likeCount: _count.likes,
    likedByMe: likes.length > 0,
  }));
}
