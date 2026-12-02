# Inkwell

A lightweight collaborative document editor: create, format, import and share documents.

**Live app:** https://inkwell-REPLACE.onrender.com (free tier, so the first load after idle can take ~50 seconds)

## Try it in 2 minutes

There are no passwords. The sign-in screen lists three seeded accounts:

| Account | Use it to… |
| --- | --- |
| Alice Owner (`alice@inkwell.test`) | create documents and share them |
| Bob Collaborator (`bob@inkwell.test`) | receive edit access |
| Carol Viewer (`carol@inkwell.test`) | receive view-only access |

1. Sign in as **Alice**. Click **+ New document**, rename it, and type with bold, italic, underline, headings and lists. Changes save automatically ("All changes saved").
2. Click **Import file** and pick a `.txt`, `.md` or `.docx` file (max 2 MB). It becomes a new editable document.
3. Open a document, click **Share**, and give Bob "Can edit" and Carol "Can view".
4. Click **Switch user** and sign in as **Bob**. The document is under **Shared with me**, marked "can edit". Edit it.
5. Sign in as **Carol** in another browser or private window. The document is view-only and refreshes on its own when Bob edits it. If Alice has it open, she sees "Bob just updated this document" with a **Load latest** button.

## Features

- **Documents:** create, rename, edit, delete (owner only), autosave, reopen by URL (`#/doc/<id>`).
- **Rich text:** bold, italic, underline, headings 1–3, bulleted and numbered lists, undo/redo, keyboard shortcuts.
- **Import:** `.txt`, `.md` and `.docx` become new documents. Other types are rejected with a clear message.
- **Sharing:** owner, editor and viewer roles. Owned and shared documents are listed separately, and the owner can revoke access.
- **Change indicator:** open documents check for other people's edits every 4 seconds.
- **Persistence:** Postgres (Neon) in production; embedded Postgres (PGlite) locally, with nothing to install.

## Run locally

Requires Node 20+.

```bash
npm install
npm run dev        # API on :3001, app on http://localhost:5173
npm test           # API tests (in-memory database)
```

Production-style run: `npm run build && npm start` serves the app and API together on `http://localhost:3001`.

Local data lives in `./data/pglite`. Delete that folder to reset it. To use a real Postgres instead, set `DATABASE_URL`.

## Deploy

`render.yaml` defines one free Render web service. Set `DATABASE_URL` to a Postgres connection string (for example, Neon's free tier). Tables and seed users are created on startup.

## More

- [ARCHITECTURE.md](ARCHITECTURE.md): what I prioritized, what I cut, and why.
- [AI_WORKFLOW.md](AI_WORKFLOW.md): how AI tools were used and checked. <!-- AI-MENTION #1 -->
- [SUBMISSION.md](SUBMISSION.md): what's included.
