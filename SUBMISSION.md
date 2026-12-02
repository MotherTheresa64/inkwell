# Submission: Inkwell (Noah Ragan)

## Links

- **Live app:** https://inkwell-xq67.onrender.com
- **Source:** `inkwell-source.zip` in this folder, also at https://github.com/MotherTheresa64/inkwell
- **Walkthrough video:** https://drive.google.com/file/d/1DGtqwZJb6le_E77d_K9BesVvjf3LkpjN/view?usp=sharing (also in `VIDEO_URL.txt`)

## Test accounts

No passwords. Pick one on the sign-in screen: `alice@inkwell.test` (owner), `bob@inkwell.test` (gets edit access), `carol@inkwell.test` (gets view access). README.md has a 2-minute test script.

## What's included

| Item | File |
| --- | --- |
| Source code | `inkwell-source.zip`: `client/` (React + TipTap), `server/` (Express API, database, importers) |
| Setup and run instructions | `README.md` |
| Architecture note | `ARCHITECTURE.md` |
| AI workflow note | `AI_WORKFLOW.md` <!-- AI-MENTION #3 --> |
| This file | `SUBMISSION.md` |
| Automated tests | `server/app.test.ts` (`npm test`) |
| Walkthrough video link | `VIDEO_URL.txt` |
| Deployment config | `render.yaml` |

## Status

**Working end to end:**
- Create, rename, edit, autosave, reopen and delete documents.
- Bold, italic, underline, headings, bulleted and numbered lists.
- Import `.txt`, `.md` and `.docx` as new documents.
- Sharing with owner, editor and viewer roles, enforced on the server. Owned and shared documents are listed separately. The owner can revoke access.
- Persistence in Postgres.
- A change indicator when someone else edits an open document.
- Mobile layout.

**Partial or deliberately simplified:**
- **Auth is mocked** with seeded accounts.
- **Simultaneous edits are last-write-wins.** The change indicator lets editors pull the latest version; viewers refresh automatically.

**Next 2–4 hours:**
1. Real-time co-editing with Yjs (TipTap's collaboration extension) over a websocket, replacing last-write-wins.
2. Version history: snapshot on save, with a list-and-restore panel.
3. Export to Markdown or PDF.
4. Real sign-in (email magic link) and session expiry.
