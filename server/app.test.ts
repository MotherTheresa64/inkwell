import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { openDb } from "./db.js";

let app: ReturnType<typeof createApp>;

async function login(email: string) {
  const res = await request(app).post("/api/login").send({ email });
  return { Authorization: `Bearer ${res.body.token}` };
}

beforeEach(async () => {
  app = createApp(await openDb("memory"));
});

describe("documents and sharing", () => {
  it("keeps documents private until shared, then enforces the shared role", async () => {
    const alice = await login("alice@inkwell.test");
    const bob = await login("bob@inkwell.test");
    const carol = await login("carol@inkwell.test");

    const created = await request(app).post("/api/documents").set(alice)
      .send({ title: "Plan", content: "<h1>Plan</h1><p><strong>bold</strong></p>" });
    expect(created.status).toBe(201);
    const id = created.body.id;

    // Not shared yet: other users can't see it (404, not 403, so ids can't be probed).
    expect((await request(app).get(`/api/documents/${id}`).set(bob)).status).toBe(404);

    await request(app).post(`/api/documents/${id}/shares`).set(alice).send({ email: "bob@inkwell.test", role: "editor" }).expect(201);
    await request(app).post(`/api/documents/${id}/shares`).set(alice).send({ email: "carol@inkwell.test", role: "viewer" }).expect(201);

    // Bob sees it under "shared", can edit, and formatting round-trips.
    const bobList = await request(app).get("/api/documents").set(bob);
    expect(bobList.body.owned).toHaveLength(0);
    expect(bobList.body.shared.map((d: any) => d.id)).toEqual([id]);
    const edited = await request(app).patch(`/api/documents/${id}`).set(bob).send({ content: "<p><em>edited by bob</em></p>" });
    expect(edited.status).toBe(200);
    expect(edited.body.updated_by_name).toBe("Bob Collaborator");

    // Carol can read but not write; neither collaborator can reshare or delete.
    expect((await request(app).get(`/api/documents/${id}`).set(carol)).body.content).toBe("<p><em>edited by bob</em></p>");
    expect((await request(app).patch(`/api/documents/${id}`).set(carol).send({ title: "x" })).status).toBe(403);
    expect((await request(app).post(`/api/documents/${id}/shares`).set(bob).send({ email: "carol@inkwell.test" })).status).toBe(403);
    expect((await request(app).delete(`/api/documents/${id}`).set(bob)).status).toBe(403);

    // Revoking access removes it.
    const bobId = bobList.body.shared[0] && (await request(app).get("/api/me").set(bob)).body.id;
    await request(app).delete(`/api/documents/${id}/shares/${bobId}`).set(alice).expect(204);
    expect((await request(app).get(`/api/documents/${id}`).set(bob)).status).toBe(404);
  });

  it("validates input and requires a session", async () => {
    expect((await request(app).get("/api/documents")).status).toBe(401);
    expect((await request(app).post("/api/login").send({ email: "nobody@x.test" })).status).toBe(401);
    const alice = await login("alice@inkwell.test");
    expect((await request(app).post("/api/documents").set(alice).send({ title: "   " })).status).toBe(400);
    expect((await request(app).get("/api/documents/abc").set(alice)).status).toBe(400);
  });
});

describe("file import", () => {
  it("turns a markdown file into a new owned document and rejects unsupported types", async () => {
    const alice = await login("alice@inkwell.test");
    const md = await request(app).post("/api/documents/import").set(alice)
      .attach("file", Buffer.from("# Notes\n\n- one\n- **two**\n"), "meeting_notes.md");
    expect(md.status).toBe(201);
    expect(md.body.title).toBe("meeting notes");
    expect(md.body.content).toContain("<h1>Notes</h1>");
    expect(md.body.content).toContain("<strong>two</strong>");

    const bad = await request(app).post("/api/documents/import").set(alice).attach("file", Buffer.from("x"), "photo.png");
    expect(bad.status).toBe(400);
    expect(bad.body.error).toMatch(/Unsupported file type/);
  });
});
