<!-- AI-MENTION #2: this whole file describes AI use -->
# AI workflow note

## Tools

- **Claude Code** (Anthropic's coding agent, Claude Opus model) was my main tool. I gave it the brief and the constraints, it planned the build and wrote the code, ran the tests, and drove a browser to check the app. I made the product and infrastructure decisions and reviewed the results.
- No other AI tools.

## Where AI materially sped things up

- **Scaffolding and wiring:** the Express API, data model, TipTap editor, sharing panel and styles came together in well under an hour instead of most of the timebox.
- **Tests:** it drafted the API tests (sharing roles, validation, import), which run against an in-memory Postgres.
- **Verifying in a real browser:** it signed in as different seeded users, created and formatted a document, shared it, made an edit as another user, and confirmed the "just updated" banner appeared.

## AI output I changed or rejected

- **Disabling TLS checks for the database connection.** The first draft set `rejectUnauthorized: false`. A security check flagged it, and I had it removed. TLS now comes from the connection string (`sslmode=require`).
- **SQLite on Render's disk.** The obvious choice, but Render's free disk is wiped whenever the service restarts, so documents would disappear. We switched to Postgres (Neon) for production and embedded Postgres locally, which keeps one SQL dialect.
- **The deployment plan.** The first plan created a Render database, but my Render account was at its service limit and its one free database slot was taken. I chose Neon's free Postgres instead.
- **Type shortcuts.** Some generated Express types didn't compile cleanly. They were fixed rather than silenced with `any`/`@ts-ignore`.
- **A startup crash** (the local data folder didn't exist yet). It only showed up when the app was actually run, which is why every change was run, not just read.

## How correctness was checked

- **Automated tests** (`npm test`): private-until-shared, editor vs viewer permissions, owner-only resharing and deletion, revoking access, input validation, and markdown import with unsupported types rejected.
- **Type checking** (`npm run typecheck`) and a production build on every change.
- **Manual end-to-end checks in the browser:** formatting survives a reload, rename, share, the cross-user edit banner, and the view-only state.
- **Security basics reviewed:** server-side access checks on every document route, 404 for documents you can't access, size limits on uploads and content, and no raw HTML rendering.
