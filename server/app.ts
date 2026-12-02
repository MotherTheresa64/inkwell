import express, { type NextFunction, type Request, type Response } from "express";
import multer from "multer";
import { randomBytes } from "node:crypto";
import type { Db } from "./db.js";
import { fileToHtml, ImportError, SUPPORTED_EXTENSIONS } from "./importers.js";

const MAX_TITLE = 200;
const MAX_CONTENT = 1_000_000; // 1 MB of HTML is far beyond a normal document
const MAX_UPLOAD = 2 * 1024 * 1024;

type User = { id: number; email: string; name: string };
type Access = "owner" | "editor" | "viewer";
type AuthedRequest = Request & { user: User };

const me = (req: Request) => (req as unknown as AuthedRequest).user;

class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export function createApp(db: Db) {
  const app = express();
  app.use(express.json({ limit: "2mb" }));
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD, files: 1 } });

  // Mock auth: pick a seeded user, get an opaque session token. Kept deliberately simple (see ARCHITECTURE.md).
  app.post("/api/login", async (req, res) => {
    const email = String(req.body?.email ?? "").trim().toLowerCase();
    const { rows } = await db.query<User>("SELECT id, email, name FROM users WHERE email = $1", [email]);
    if (!rows[0]) throw new HttpError(401, "Unknown user. Use one of the seeded accounts.");
    const token = randomBytes(24).toString("hex");
    await db.query("INSERT INTO sessions (token, user_id) VALUES ($1, $2)", [token, rows[0].id]);
    res.json({ token, user: rows[0] });
  });

  app.get("/api/seed-users", async (_req, res) => {
    const { rows } = await db.query("SELECT email, name FROM users ORDER BY id");
    res.json(rows);
  });

  const auth = async (req: Request, _res: Response, next: NextFunction) => {
    const token = req.get("authorization")?.replace(/^Bearer /, "");
    if (!token) throw new HttpError(401, "Sign in first.");
    const { rows } = await db.query<User>(
      "SELECT u.id, u.email, u.name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = $1", [token]);
    if (!rows[0]) throw new HttpError(401, "Session expired. Sign in again.");
    (req as unknown as AuthedRequest).user = rows[0];
    next();
  };
  app.use("/api", auth);

  app.get("/api/me", (req, res) => res.json(me(req)));

  app.get("/api/users", async (req, res) => {
    const { rows } = await db.query("SELECT id, email, name FROM users WHERE id <> $1 ORDER BY name", [me(req).id]);
    res.json(rows);
  });

  async function access(docId: number, userId: number): Promise<Access | null> {
    const { rows } = await db.query<{ owner_id: number; role: Access | null }>(
      `SELECT d.owner_id, s.role FROM documents d
       LEFT JOIN shares s ON s.document_id = d.id AND s.user_id = $2 WHERE d.id = $1`, [docId, userId]);
    if (!rows[0]) return null;
    return rows[0].owner_id === userId ? "owner" : rows[0].role;
  }

  // 404 (not 403) when you have no access, so document ids can't be probed.
  async function requireAccess(req: Request, needed: Access[]) {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, "Invalid document id.");
    const role = await access(id, me(req).id);
    if (!role) throw new HttpError(404, "Document not found.");
    if (!needed.includes(role)) throw new HttpError(403, role === "viewer" ? "You have view-only access." : "Only the owner can do that.");
    return { id, role };
  }

  const DOC_FIELDS = `d.id, d.title, d.created_at, d.updated_at, o.name AS owner_name, o.email AS owner_email,
                      ub.name AS updated_by_name`;
  const DOC_JOINS = `JOIN users o ON o.id = d.owner_id LEFT JOIN users ub ON ub.id = d.updated_by`;

  app.get("/api/documents", async (req, res) => {
    const uid = me(req).id;
    const owned = await db.query(`SELECT ${DOC_FIELDS}, 'owner' AS role FROM documents d ${DOC_JOINS}
                                  WHERE d.owner_id = $1 ORDER BY d.updated_at DESC`, [uid]);
    const shared = await db.query(`SELECT ${DOC_FIELDS}, s.role FROM documents d ${DOC_JOINS}
                                   JOIN shares s ON s.document_id = d.id WHERE s.user_id = $1 ORDER BY d.updated_at DESC`, [uid]);
    res.json({ owned: owned.rows, shared: shared.rows });
  });

  async function createDoc(ownerId: number, title: string, content: string) {
    const { rows } = await db.query<{ id: number }>(
      "INSERT INTO documents (owner_id, title, content, updated_by) VALUES ($1, $2, $3, $1) RETURNING id", [ownerId, title, content]);
    return rows[0].id;
  }

  async function loadDoc(id: number, role: Access) {
    const { rows } = await db.query(`SELECT ${DOC_FIELDS}, d.content FROM documents d ${DOC_JOINS} WHERE d.id = $1`, [id]);
    return { ...rows[0], role };
  }

  app.post("/api/documents", async (req, res) => {
    const title = cleanTitle(req.body?.title ?? "Untitled document");
    const content = cleanContent(req.body?.content ?? "");
    const id = await createDoc(me(req).id, title, content);
    res.status(201).json(await loadDoc(id, "owner"));
  });

  app.post("/api/documents/import", upload.single("file"), async (req, res) => {
    if (!req.file) throw new HttpError(400, `Choose a file to import (${SUPPORTED_EXTENSIONS.join(", ")}).`);
    const { title, html } = await fileToHtml(req.file.originalname, req.file.buffer);
    const id = await createDoc(me(req).id, cleanTitle(title), cleanContent(html));
    res.status(201).json(await loadDoc(id, "owner"));
  });

  app.get("/api/documents/:id", async (req, res) => {
    const { id, role } = await requireAccess(req, ["owner", "editor", "viewer"]);
    res.json(await loadDoc(id, role));
  });

  // Lightweight "has someone else changed this?" check used for the live-update indicator.
  app.get("/api/documents/:id/meta", async (req, res) => {
    const { id } = await requireAccess(req, ["owner", "editor", "viewer"]);
    const { rows } = await db.query(
      "SELECT d.updated_at, ub.name AS updated_by_name FROM documents d LEFT JOIN users ub ON ub.id = d.updated_by WHERE d.id = $1", [id]);
    res.json(rows[0]);
  });

  app.patch("/api/documents/:id", async (req, res) => {
    const { id, role } = await requireAccess(req, ["owner", "editor"]);
    const sets: string[] = [];
    const params: unknown[] = [];
    if (req.body?.title !== undefined) { params.push(cleanTitle(req.body.title)); sets.push(`title = $${params.length}`); }
    if (req.body?.content !== undefined) { params.push(cleanContent(req.body.content)); sets.push(`content = $${params.length}`); }
    if (!sets.length) throw new HttpError(400, "Nothing to update.");
    params.push(me(req).id, id);
    await db.query(`UPDATE documents SET ${sets.join(", ")}, updated_at = now(), updated_by = $${params.length - 1}
                    WHERE id = $${params.length}`, params);
    res.json(await loadDoc(id, role));
  });

  app.delete("/api/documents/:id", async (req, res) => {
    const { id } = await requireAccess(req, ["owner"]);
    await db.query("DELETE FROM documents WHERE id = $1", [id]);
    res.status(204).end();
  });

  app.get("/api/documents/:id/shares", async (req, res) => {
    const { id } = await requireAccess(req, ["owner", "editor", "viewer"]);
    const { rows } = await db.query(
      "SELECT u.id, u.email, u.name, s.role FROM shares s JOIN users u ON u.id = s.user_id WHERE s.document_id = $1 ORDER BY u.name", [id]);
    res.json(rows);
  });

  app.post("/api/documents/:id/shares", async (req, res) => {
    const { id } = await requireAccess(req, ["owner"]);
    const email = String(req.body?.email ?? "").trim().toLowerCase();
    const role = req.body?.role ?? "editor";
    if (role !== "viewer" && role !== "editor") throw new HttpError(400, "Role must be viewer or editor.");
    const { rows } = await db.query<User>("SELECT id, email, name FROM users WHERE email = $1", [email]);
    if (!rows[0]) throw new HttpError(404, "No user with that email.");
    if (rows[0].id === me(req).id) throw new HttpError(400, "You already own this document.");
    await db.query(`INSERT INTO shares (document_id, user_id, role) VALUES ($1, $2, $3)
                    ON CONFLICT (document_id, user_id) DO UPDATE SET role = EXCLUDED.role`, [id, rows[0].id, role]);
    res.status(201).json({ ...rows[0], role });
  });

  app.delete("/api/documents/:id/shares/:userId", async (req, res) => {
    const { id } = await requireAccess(req, ["owner"]);
    await db.query("DELETE FROM shares WHERE document_id = $1 AND user_id = $2", [id, Number(req.params.userId)]);
    res.status(204).end();
  });

  app.use("/api", (_req, _res) => { throw new HttpError(404, "Not found."); });

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError || err instanceof ImportError) return res.status(err.status).json({ error: err.message });
    if (err instanceof multer.MulterError) {
      return res.status(400).json({ error: err.code === "LIMIT_FILE_SIZE" ? "File is too large (max 2 MB)." : err.message });
    }
    if (err?.type === "entity.too.large") return res.status(413).json({ error: "Document is too large." });
    console.error(err);
    res.status(500).json({ error: "Something went wrong. Please try again." });
  });

  return app;
}

function cleanTitle(v: unknown) {
  const t = String(v ?? "").replace(/\s+/g, " ").trim();
  if (!t) throw new HttpError(400, "Title can't be empty.");
  if (t.length > MAX_TITLE) throw new HttpError(400, `Title must be ${MAX_TITLE} characters or fewer.`);
  return t;
}

function cleanContent(v: unknown) {
  if (typeof v !== "string") throw new HttpError(400, "Content must be a string.");
  if (v.length > MAX_CONTENT) throw new HttpError(413, "Document is too large.");
  return v;
}
