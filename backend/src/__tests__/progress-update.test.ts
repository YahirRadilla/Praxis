import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { app, createPublishedProject, registerUser, request } from "./helpers";
import { prisma } from "../repositories/prisma-client";

describe("progress updates", () => {
  it("rejects an activityId that belongs to a different project with 400", async () => {
    const owner = await registerUser("STUDENT", "Owner Progress");
    const projectA = await createPublishedProject(owner.token);
    const projectB = await createPublishedProject(owner.token);

    const activityInB = await request(app)
      .post(`/api/projects/${projectB.id}/activities`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ title: "Actividad de B", dueDate: new Date(Date.now() + 86_400_000).toISOString() });
    expect(activityInB.status).toBe(201);

    const crossRes = await request(app)
      .post(`/api/projects/${projectA.id}/progress-updates`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ text: "Avance", activityId: activityInB.body.id });
    expect(crossRes.status).toBe(400);

    const activityInA = await request(app)
      .post(`/api/projects/${projectA.id}/activities`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ title: "Actividad de A", dueDate: new Date(Date.now() + 86_400_000).toISOString() });

    const validRes = await request(app)
      .post(`/api/projects/${projectA.id}/progress-updates`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ text: "Avance válido", activityId: activityInA.body.id });
    expect(validRes.status).toBe(201);
  });

  describe("idempotent publish (clientRequestId)", () => {
    function publish(token: string, projectId: number, body: Record<string, unknown>) {
      return request(app)
        .post(`/api/projects/${projectId}/progress-updates`)
        .set("Authorization", `Bearer ${token}`)
        .send(body);
    }

    it("returns the update created earlier instead of a duplicate when the key is retried", async () => {
      const owner = await registerUser("STUDENT", "Owner Idempotent");
      const project = await createPublishedProject(owner.token);
      const clientRequestId = randomUUID();
      const body = { text: "Avance offline", postedToFeed: true, clientRequestId };

      const first = await publish(owner.token, project.id, body);
      expect(first.status).toBe(201);

      // The response of the first request was "lost"; the client retries.
      const retry = await publish(owner.token, project.id, body);
      expect(retry.status).toBe(200);
      expect(retry.body.id).toBe(first.body.id);

      const count = await prisma.progressUpdate.count({ where: { projectId: project.id } });
      expect(count).toBe(1);
    });

    it("creates only one update when the same key arrives twice at once", async () => {
      const owner = await registerUser("STUDENT", "Owner Concurrent");
      const project = await createPublishedProject(owner.token);
      const body = { text: "Avance", postedToFeed: true, clientRequestId: randomUUID() };

      const [a, b] = await Promise.all([publish(owner.token, project.id, body), publish(owner.token, project.id, body)]);
      expect([a.status, b.status].sort()).toEqual([200, 201]);
      expect(a.body.id).toBe(b.body.id);
      expect(await prisma.progressUpdate.count({ where: { projectId: project.id } })).toBe(1);
    });

    it("keeps keys separate per author and allows posts without a key", async () => {
      const owner = await registerUser("STUDENT", "Owner Scope");
      const other = await registerUser("STUDENT", "Other Scope");
      const ownProject = await createPublishedProject(owner.token);
      const otherProject = await createPublishedProject(other.token);
      const clientRequestId = randomUUID();

      expect((await publish(owner.token, ownProject.id, { text: "A", clientRequestId })).status).toBe(201);
      // Same key from another author is a different request, not a replay.
      expect((await publish(other.token, otherProject.id, { text: "B", clientRequestId })).status).toBe(201);
      // Without a key, identical posts are still allowed (normal composer).
      expect((await publish(owner.token, ownProject.id, { text: "Sin clave" })).status).toBe(201);
      expect((await publish(owner.token, ownProject.id, { text: "Sin clave" })).status).toBe(201);
    });

    it("rejects reusing a key for another project with 409", async () => {
      const owner = await registerUser("STUDENT", "Owner Reuse");
      const projectA = await createPublishedProject(owner.token);
      const projectB = await createPublishedProject(owner.token);
      const clientRequestId = randomUUID();

      expect((await publish(owner.token, projectA.id, { text: "A", clientRequestId })).status).toBe(201);
      expect((await publish(owner.token, projectB.id, { text: "A", clientRequestId })).status).toBe(409);
    });

    it("rejects a key that is not a UUID", async () => {
      const owner = await registerUser("STUDENT", "Owner Invalid Key");
      const project = await createPublishedProject(owner.token);

      const res = await publish(owner.token, project.id, { text: "A", clientRequestId: "no-es-uuid" });
      expect(res.status).toBe(400);
    });
  });
});
