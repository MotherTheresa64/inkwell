# Architecture note

## Shape

```
React + TipTap (client/)  ──fetch /api──▶  Express API (server/app.ts)  ──SQL──▶  Postgres
                                            one Node process serves both        Neon in prod, PGlite locally/tests
```

- **One deployable.** The Express server serves the built React app and the JSON API, so there's one service, one URL, and no CORS.
- **One SQL dialect everywhere.** Production uses Postgres. Local dev and tests use PGlite (Postgres compiled to WASM), so reviewers can run it with `npm install` alone, and tests run against the same SQL as production. `server/db.ts` is the only place that knows which one is in use.
- **Content is stored as HTML** from the editor. Imports (`.md` via `marked`, `.docx` via `mammoth`) also produce HTML, so every source flows into the same model. The editor's schema only keeps the nodes it supports (paragraphs, headings, lists, bold, italic, underline), so imported scripts, styles or event attributes are dropped. Stored HTML is never injected raw into the page.

## Data model

`users`, `sessions` (opaque token to user), `documents` (owner, title, content, updated_at/updated_by), and `shares` (document, user, role: `viewer`|`editor`, primary key on the pair).

Access is decided in one function (`requireAccess`): owner, then share role, then nothing. Documents you can't access return **404, not 403**, so ids can't be probed. Only owners can share, unshare or delete. Viewers get 403 on writes.

## What I prioritized

1. **A solid core loop:** create, edit with formatting, autosave, and reopen. This is what users feel most, so it got the most care (debounced saves, a visible save state, a flush on navigate-away, error states).
2. **Sharing that actually enforces access** on the server, with roles. It's tested end to end.
3. **Zero-setup local run and a real deployment.** Reviewers shouldn't need Docker or a database to try it.

## What I deliberately cut

- **Real auth.** Seeded accounts plus a session token show the ownership and sharing logic without spending the timebox on passwords and email.
- **Real-time co-editing (CRDT/OT).** Saves are last-write-wins. To make that safe enough, editors see a "someone just updated this" banner (4-second polling) and choose when to load the latest. Viewers refresh automatically. Next step: Yjs plus a websocket provider; TipTap supports it directly.
- **Version history, comments, export.** These are the natural next features (see SUBMISSION.md).
- **Attachments.** Import-as-new-document is more useful for a docs product than attaching files, and needs no file storage service.

## Limits I'd fix next

- Last-write-wins can drop an edit if two editors type at the same moment.
- Sessions never expire, and there's no rate limiting. Both are fine for a demo, not for production.
- The client bundle is ~500 KB (TipTap and ProseMirror). It could be split if load time mattered.
