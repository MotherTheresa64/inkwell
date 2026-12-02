import express from "express";
import { existsSync } from "node:fs";
import path from "node:path";
import { createApp } from "./app.js";
import { openDb } from "./db.js";

const db = await openDb();
const app = createApp(db);

// In production the API also serves the built React app.
const dist = path.resolve("dist");
if (existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(dist, "index.html")));
}

const port = Number(process.env.PORT ?? 3001);
app.listen(port, () => console.log(`Inkwell listening on http://localhost:${port}`));
