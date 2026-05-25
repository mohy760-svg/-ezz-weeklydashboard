# EZZ Steel Weekly Dashboard — Multi-User Edition

The original single-file HTML dashboard, now backed by a tiny Node.js + Express
server so every admin edit is **persisted to a shared store and pushed live
to all connected viewers**. The visual layout, charts, admin panel, currency
toggles, print view, and Excel import/export are **unchanged**.

---

## What changed (and what didn't)

| Layer | Before | After |
|---|---|---|
| HTML / CSS / charts | localStorage-backed single file | **identical** — not touched |
| Source of truth | `localStorage` (per browser) | `data.json` on the server |
| Persistence call site | 1 function (`saveReportData`) | same function — now POSTs to `/api/data` |
| Cross-user sync | none | poll `/api/version` every 5 s; pull on change |
| Admin in-progress edits | n/a | polling auto-pauses while admin drawer is open |
| Offline behaviour | n/a | falls back to the localStorage cache, shows subtle pill |

Three things to know:

1. **All shared report data** (`reportData`, `reportOverrides`) lives on the
   server. Per-user UI preferences (`chartCurrency` — the EGP/USD toggle on
   individual charts) intentionally stay in each browser's localStorage so one
   user's view doesn't override another's.
2. **`saveReportData()` is now debounced** (~600 ms) so a rapid burst of
   inline edits collapses into one POST.
3. **Polling pauses while the admin drawer is open** and pushes immediately on
   Done — this guarantees no editor's in-progress changes get clobbered.

---

## Files in this folder

```
server.js          Express app: GET/POST /api/data, GET /api/version, static index.html
package.json       Express dependency + start script
index.html         Original dashboard with the sync layer wired in
data.json          Auto-created on first save; holds the shared state
data.bak.json      Auto-created backup written before each save
```

---

## Run locally

```bash
cd dashboard-server
npm install            # one-time
npm start              # or: node server.js
# → open http://localhost:3000  in two browser windows; edits in one
#   appear in the other within ~5 seconds.
```

Requires **Node.js 18 or newer**. The server uses port 3000 by default; set
`PORT` to override:

```bash
PORT=8080 npm start
```

---

## Deploy to free hosting

The server is a standard Node.js Express app — any platform that runs Node
will work. The two things to set are:

- **Start command:** `node server.js` (already in `package.json` as `npm start`)
- **Port:** the platform sets `process.env.PORT`; `server.js` honors it.

### Render

1. Push this folder to a GitHub repository.
2. Render → **New** → **Web Service** → connect the repo.
3. Settings:
   - Build command: `npm install`
   - Start command: `npm start`
   - Plan: Free is fine for a small team.
4. Deploy. Render gives you a public URL like
   `https://your-app.onrender.com`.

> **Persistence note:** Render's free disk is **ephemeral**, so `data.json` is
> wiped on every redeploy/restart. For longer retention either upgrade to a
> persistent disk (cheap), or swap the file storage in `server.js` for a
> hosted store like Render's Postgres or a remote object store. The
> in-memory + atomic-write logic stays identical.

### Railway

1. New project → **Deploy from GitHub repo**.
2. Railway auto-detects Node, runs `npm install` and `npm start`.
3. Add a volume to `/app` if you want `data.json` to persist across deploys.

### Replit

1. Create a new Repl → **Import from GitHub** (or upload this folder).
2. Replit auto-runs `npm start`.
3. Use Replit's built-in deployments to get a public URL.

For any provider, no environment variables are required besides `PORT`
(which the provider sets automatically).

---

## API reference

| Method | Path | Returns |
|---|---|---|
| `GET`  | `/api/data`    | `{ reportData, reportOverrides, version }` |
| `GET`  | `/api/version` | `{ version }` (cheap — used for polling) |
| `POST` | `/api/data`    | `{ ok: true, version }` after atomic write |
| `GET`  | `/` (and any static path) | serves `index.html` and any sibling files |

Writes are serialized through an in-process promise chain (last-write-wins,
as the brief allows). On every successful POST the previous `data.json` is
copied to `data.bak.json` first, so you always have one rollback step.

---

## Operational notes

- **Backup:** `data.bak.json` is automatically written before each save.
  For weekly off-host backup, just copy `data.json` to S3 / Drive on a cron.
- **Reset to defaults:** stop the server, delete `data.json` and
  `data.bak.json`, restart — the next client that loads will reseed it from
  the dashboard's built-in `DEFAULT_DATA`.
- **Concurrent writes:** if two admins save at the same instant, the second
  POST wins. The server increments `version` on every accepted write, so the
  losing client will pick up the winner's state on its next poll (within 5 s).
- **Status pill:** a small pill in the bottom-right corner shows
  `Saving…` → `Saved` on each push, and switches to
  `Offline — using cached data` if the server is unreachable. It is hidden in
  print views (carries the `no-print` class).
