import { PGlite } from "@electric-sql/pglite";
import { mkdirSync } from "node:fs";
import pg from "pg";

// One tiny interface over two drivers: real Postgres in production (DATABASE_URL),
// embedded Postgres (PGlite) for local dev and tests, so there is one SQL dialect everywhere.
export interface Db {
  query<T = any>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
}

export async function openDb(url = process.env.DATABASE_URL): Promise<Db> {
  let db: Db;
  if (url === "memory") {
    db = new PGlite();
  } else if (url) {
    // TLS comes from the URL itself (e.g. ?sslmode=require); Render's internal URL is on a private network.
    const pool = new pg.Pool({ connectionString: url });
    db = { query: (sql, params) => pool.query(sql, params as any[]) as any };
  } else {
    mkdirSync("./data", { recursive: true });
    db = new PGlite("./data/pglite");
  }
  await migrate(db);
  return db;
}

export const SEED_USERS = [
  { email: "alice@inkwell.test", name: "Alice Owner" },
  { email: "bob@inkwell.test", name: "Bob Collaborator" },
  { email: "carol@inkwell.test", name: "Carol Viewer" },
];

async function migrate(db: Db) {
  const statements = [
    `CREATE TABLE IF NOT EXISTS users (
       id SERIAL PRIMARY KEY,
       email TEXT UNIQUE NOT NULL,
       name TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS sessions (
       token TEXT PRIMARY KEY,
       user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
       created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
    `CREATE TABLE IF NOT EXISTS documents (
       id SERIAL PRIMARY KEY,
       owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
       title TEXT NOT NULL,
       content TEXT NOT NULL DEFAULT '',
       created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
       updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
       updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL)`,
    `CREATE TABLE IF NOT EXISTS shares (
       document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
       user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
       role TEXT NOT NULL CHECK (role IN ('viewer','editor')),
       PRIMARY KEY (document_id, user_id))`,
  ];
  for (const s of statements) await db.query(s);
  for (const u of SEED_USERS) {
    await db.query("INSERT INTO users (email, name) VALUES ($1, $2) ON CONFLICT (email) DO NOTHING", [u.email, u.name]);
  }
}
