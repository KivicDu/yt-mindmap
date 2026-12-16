# YouTube Mind Map Generator

[![CI](https://github.com/KivicDu/yt-mindmap/actions/workflows/ci.yml/badge.svg)](https://github.com/KivicDu/yt-mindmap/actions/workflows/ci.yml)

An AI-powered real-time mind map generator that builds a mind map in parallel as a YouTube lecture video plays.

## Project Overview

This project creates a dual-view setup: alongside the YouTube video, there's a dedicated space for building a mind map in real-time. As the lecture progresses, the mind map updates accordingly to help learners focus and better retain information.

## Tech Stack

### Frontend
- React 19 + TypeScript + Vite
- YouTube IFrame API / react-youtube
- markmap (for mind map visualization)

### Backend
- FastAPI (Python)
- PostgreSQL 18 + SQLAlchemy 2 + Alembic
- JWT access tokens, HttpOnly refresh cookie, bcrypt password hashing
- youtube-transcript-api
- Optional audio fallback: `yt-dlp` + `ffmpeg` → Gemini (ADR 0012, default off)
- Google Gemini API (`google-genai` SDK)
- Server-Sent Events (SSE) for real-time updates

## Features

- [x] YouTube URL input
- [x] Video playback with dual-view layout
- [x] Real-time transcript extraction
- [x] Incremental AI-powered mind map generation (every ~15 seconds)
- [x] Every generated node is grounded in caption evidence before it is shown (see [ADR 0017](docs/adr/0017-grounded-map-nodes.md))
- [x] SSE for pushing updates to the frontend
- [x] Minimal diff merging into the mind map
- [x] Basic controls (pause auto-updates, manual update)
- [x] Subtitle upload fallback for videos without captions (`.srt` / `.vtt`)
- [x] Optional ASR fallback: IVAN listens to the audio of a captionless video and produces timestamped cues (`ASR_ENABLED=true`, sign-in + daily quota required; see [ADR 0012](docs/adr/0012-audio-fallback-asr.md))
- [x] Seek handling (backward seek is ignored, forward jumps are capped per update)
- [x] Session recovery if the backend restarts mid-lecture
- [x] Mind map cache per video (reopening a video restores the map instantly)
- [x] Disk persistence for the mind map cache (survives backend restarts)
- [x] Session TTL + limits (signed-in sessions expire after 2 hours inactive; guest sessions after 24 hours)
- [x] Highlight new nodes and auto-pan to them
- [x] Focus recent mode (collapse older branches)
- [x] Node tree with stable ids as the source of truth (Markdown is generated)
- [x] Edit any node: rename it, attach a note, pin it (edits survive AI updates and reloads)
- [x] Pinned branches stay open in "focus recent" mode
- [x] Click a topic to seek the video to its timestamp
- [x] Retry with exponential backoff and request timeout for AI calls
- [x] Rolling context (truncated map + compact summary) to control token cost
- [x] Health endpoint, configurable CORS, Docker images and CI
- [x] Accounts: email + password sign-up, login, silent session restore and logout
- [x] Google & GitHub OAuth (code complete; needs client credentials, see [docs/auth-oauth.md](docs/auth-oauth.md))
- [x] Protected `/dashboard` with sidebar, account settings and sign-out
- [x] Guests can view and edit in the workspace; login is required to save projects or export maps
- [x] Saved projects: the whole map (nodes, notes, pins, transcript, AI pointer) is stored per account
- [x] Autosave while signed in; guest drafts stay in browser storage for up to 24 hours
- [x] Dashboard CRUD: overview stats, recent projects, separate drafts, search, rename, duplicate, delete, promote, and 10-per-page pagination on projects, drafts, shared and trash lists
- [x] Owner-only Practice for saved projects at `/app/:projectId/practice`:
  recall hidden branches and key points, see correct/incorrect map highlights,
  and opt into in-app reminders surfaced on the Dashboard when due
- [x] Reopen a project without calling YouTube again
- [x] Share a link with view-only or edit access; anonymous visitors can read, editing needs an account
- [x] Invite by email (including before registration) and see shared projects under “Được chia sẻ”
- [x] Realtime collaboration: editors share one live session, node edits and AI diffs arrive over SSE
- [x] Revoke by turning sharing off (old link dies) or rotate to a new link; only the owner can delete or change settings
- [x] Account self-service: change the display name, password and email address
- [x] Email verification, password reset and email change with single-use, hashed tokens
- [x] Email delivery through SMTP (Mailpit locally) or the development log
- [x] Refresh tokens are registered server-side, so logout, password changes, resets and email changes revoke them
- [x] Rate limits on auth endpoints and AI calls, plus a daily AI quota per user/anonymous IP
- [x] Account deletion: confirm the email (and password for local accounts), hard-delete every project and session, send a final notice
- [x] Friendly 404 page and a global error boundary instead of a blank screen
- [x] Privacy, Terms and Contact pages (template copy, contact address from `VITE_CONTACT_EMAIL`)
- [x] SMTP settings and an optional Mailpit profile in Docker
- [x] `pg_dump` backup/restore scripts and a runbook for the Postgres volume
- [x] Trash: deleting a project keeps it for 30 days, with an undo toast and permanent purge
- [x] Tags per project with filter chips, and content search across labels, notes, captions and summaries
- [x] Map version history with rollback; restoring keeps the replaced map and syncs every open tab
- [x] Chapter rail built from the map's timed topics
- [x] Bilingual captions: a second YouTube track shown under the primary one
- [x] Sourced node context: selecting a branch slides a lookup panel up under the video; a typed term returns a short Wikipedia extract with attribution, only on an exact title match. Enabled by default; set `ENTITY_CONTEXT_ENABLED=false` to disable (see [ADR 0020](docs/adr/0020-sourced-entity-context.md)).
- [x] Toast feedback, loading skeletons, workspace keyboard shortcuts and a WCAG AA accessibility pass

## Getting Started

> Local Postgres is for development only. On a domain, the API still uses
> PostgreSQL, but `DATABASE_URL` must point at a server the API can reach: the
> `db` service in Docker Compose on the same host, or a managed Postgres
> (Neon, Supabase, Railway, Render, RDS, ...). See
> [docs/deploy-handoff.md](docs/deploy-handoff.md#database-keep-postgres-point-it-at-a-real-server).

### Option A — Docker (one command)

```bash
export GEMINI_API_KEY=your_gemini_key_here
export JWT_SECRET_KEY="$(python3 -c 'import secrets; print(secrets.token_urlsafe(48))')"
docker compose up --build
```

Open http://localhost:8080. The API runs on http://localhost:8001 (docs at
`/docs`), the mind map cache is kept in the `mindmap-data` volume, and accounts
in the `mindmap-db` Postgres volume. Migrations run automatically on start.

> `VITE_API_BASE` is baked into the frontend at build time. When deploying,
> rebuild with `--build-arg VITE_API_BASE=https://your-api-host` and set
> `ALLOWED_ORIGINS` to the frontend origin.
>
> Email: set `EMAIL_BACKEND=smtp` plus `SMTP_HOST`, `SMTP_PORT`,
> `SMTP_USERNAME`, `SMTP_PASSWORD` and `SMTP_FROM` to send real verification,
> reset and deletion mail. For a local inbox, run
> `docker compose --profile mailpit up -d` and use `SMTP_HOST=mailpit`,
> `SMTP_PORT=1025`, `SMTP_STARTTLS=false`; the UI is at http://localhost:8025.
>
> Legal pages read `VITE_CONTACT_EMAIL` at build time (default
> `contact@ytmindmap.local`). Back up the database with
> `./scripts/backup-db.sh`; see [docs/backup-restore.md](docs/backup-restore.md).

### Option B — Local development

#### 1. Backend

```bash
cd backend
python -m venv venv
source venv/bin/activate          # Windows: venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env              # then set GEMINI_API_KEY, DATABASE_URL, JWT_SECRET_KEY
```

Accounts need PostgreSQL. Install it and create the role/database once:

```bash
brew install postgresql@18
brew services start postgresql@18
psql -h 127.0.0.1 -d postgres -c "create role ytmindmap with login password 'ytmindmap';"
psql -h 127.0.0.1 -d postgres -c "create database ytmindmap owner ytmindmap;"
```

From the repository root, start the backend with:

```bash
./scripts/dev-backend.sh
```

The script starts the Homebrew service when Postgres is down, waits until it
accepts connections, applies `alembic upgrade head` and then runs uvicorn with
reload. Extra flags are passed to uvicorn (`./scripts/dev-backend.sh --port 8002`).
Homebrew also registers Postgres to start at login, so it normally stays up
between reboots.

To run the server yourself instead:

```bash
cd backend
./venv/bin/alembic upgrade head
./venv/bin/uvicorn main:app --port 8001 --host 127.0.0.1 --reload
```

API docs: http://127.0.0.1:8001/docs · Health: http://127.0.0.1:8001/healthz

Google/GitHub sign-in is optional and off until you add client credentials —
see [docs/auth-oauth.md](docs/auth-oauth.md).

Account emails (verification, password reset, email change) work without a mail
server: `EMAIL_BACKEND=log` is the default and writes the message to the
backend log; with `DEBUG_EMAIL_LINKS=true` locally the dashboard also shows a
one-click link. Registration sends the verification link automatically (best
effort; a mail outage never blocks sign-up), and an unverified account shows a
badge in the dashboard header linking to Settings to resend it. To see the
messages as email locally, run
[Mailpit](https://mailpit.axllent.org/) and switch the backend to SMTP:

```bash
brew install mailpit && mailpit          # web UI on http://127.0.0.1:8025
# backend/.env
EMAIL_BACKEND=smtp
SMTP_HOST=127.0.0.1
SMTP_PORT=1025
SMTP_STARTTLS=false
```

In production set `EMAIL_BACKEND=smtp`, a real `SMTP_HOST`/credentials and
`SMTP_FROM`, and keep `DEBUG_EMAIL_LINKS=false`.

#### 2. Frontend

```bash
cd frontend
npm install
npm run dev -- --port 5173 --host 127.0.0.1
```

Open http://127.0.0.1:5173 (or http://localhost:5173), paste a YouTube lecture URL, then press **Load Video** and play.

The Vite dev server proxies backend paths on the same origin (`/api`, `/transcript`,
`/update-map`, `/node`, `/session`, `/stream`, `/video-info`, `/output-language`),
so login cookies survive a reload on both loopback spellings. Leave
`VITE_API_BASE` unset in development; set it only when the API is served from a
different origin. Override the proxy target with `VITE_API_PROXY_TARGET` if the
backend is not on `http://127.0.0.1:8001`.

If the video has no captions, enter its URL and use **Upload .srt / .vtt** with a subtitle file.

## Testing and CI

```bash
# Backend
cd backend
pip install -r requirements-dev.txt
ruff check .
pytest

# Frontend
cd frontend
npm run lint
npm test
npm run build
```

`.github/workflows/ci.yml` runs the same commands on every push and pull
request to `main` and `develop`, plus a Docker job that builds both images,
smoke-tests the backend `/healthz` endpoint and checks the nginx-served bundle.

## Project Structure

```
yt-mindmap/
├── backend/
│   ├── main.py            # FastAPI app: transcript, SSE, update-map, health
│   ├── ai_engine.py       # Gemini calls, retries, payload normalisation
│   ├── node_tree.py       # Node ids, merge/dedupe, Markdown projection
│   ├── chunking.py        # Pure chunk/seek rules (unit-tested)
│   ├── subtitles.py       # .srt / .vtt parser (unit-tested)
│   ├── transcript.py      # YouTube captions fetcher
│   ├── app/               # Accounts: settings, DB session, User model, auth + OAuth routes
│   ├── alembic/           # Migrations (alembic upgrade head)
│   └── tests/             # pytest suite
├── frontend/
│   └── src/
│       ├── pages/         # Home, Auth (login/register), Dashboard, Workspace, Practice
│       ├── context/       # Auth + MindmapConfig providers
│       ├── lib/           # API client + pure tree helpers (+ vitest)
│       └── components/    # markmap wrapper, route guard
├── docs/
│   ├── architecture.md    # flows, invariants, data model
│   ├── auth-oauth.md      # Google/GitHub console setup
│   └── adr/               # architecture decision records
├── docker-compose.yml
└── .github/workflows/ci.yml
```

## Documentation

- [Architecture](docs/architecture.md) — component and sequence diagrams, invariants
- [Phạm vi sản phẩm](docs/product-scope.md) — what this tool teaches, and what it refuses
- [Auth & OAuth setup](docs/auth-oauth.md) — Google/GitHub client IDs, flow, troubleshooting
- [Phạm vi sản phẩm](docs/product-scope.md) — content gate, study loop and stated limits
- [ADR 0001](docs/adr/0001-incremental-budgeted-ai.md) — incremental, budgeted AI calls
- [ADR 0002](docs/adr/0002-sessions-sse-disk-cache.md) — sessions, SSE, disk cache
- [ADR 0003](docs/adr/0003-markdown-to-node-tree.md) — node tree as the source of truth
- [ADR 0004](docs/adr/0004-collaboration-scope.md) — collaboration scope
- [ADR 0005](docs/adr/0005-accounts-jwt-oauth.md) — accounts, JWT and OAuth
- [ADR 0006](docs/adr/0006-saved-projects.md) — saved projects, autosave and per-user notes
- [ADR 0007](docs/adr/0007-sharing-and-collaboration.md) — sharing, invites and realtime collaboration
- [ADR 0008](docs/adr/0008-account-security.md) — profile, email verification and refresh-token revocation
- [ADR 0009](docs/adr/0009-account-recovery.md) — SMTP delivery, password reset and email change
- [ADR 0010](docs/adr/0010-production-readiness.md) — rate limits, account deletion, legal pages and backups
- [ADR 0011](docs/adr/0011-learning-workflow.md) — trash, tags, versions, chapters and bilingual captions
- [ADR 0012](docs/adr/0012-audio-fallback-asr.md) — audio fallback for videos without captions (implemented, default-off via `ASR_ENABLED`)
- [ADR 0013](docs/adr/0013-thinking-map-content.md) — the map type decides what the AI extracts
- [ADR 0014](docs/adr/0014-self-check-and-review.md) — self-check and optional review (shipped)
- [ADR 0015](docs/adr/0015-output-language.md) — the map follows the learner's language, not the caption's
- [ADR 0016](docs/adr/0016-youtube-search.md) — search lectures in-app with a study-field label (default-off, needs a Data API key)
- [ADR 0017](docs/adr/0017-grounded-map-nodes.md) — every map node is checked against captions before it is shown
- [ADR 0019](docs/adr/0019-allowlist-content-gate.md) — the owner's allowlist is the only content gate
- [ADR 0020](docs/adr/0020-sourced-entity-context.md) — a node's context card comes from Wikipedia or it does not appear (default-off)
- [ADR 0021](docs/adr/0021-two-tier-content-permission.md) — study stays open; only an approved source can be shared
- [Backup and restore](docs/backup-restore.md) — `pg_dump` scripts and the restore runbook
- [Contributing workflow](CONTRIBUTING.md) — branch model and commit conventions

## How It Works

1. The frontend loads the transcript and opens an SSE connection to the backend.
2. While the video plays, the frontend asks the backend every ~15 seconds to process newly watched content.
3. The backend sends only the new transcript slice to Gemini, which returns new mind map nodes as JSON.
4. Each node gets a stable id; new branches are merged into the tree, folding repeated labels into the node that already exists.
5. The whole tree is pushed to the browser over SSE, which renders it with `markmap-view` (node ids are kept on every label, and Markdown is only a generated projection).

## Known Limitations

- Sessions are stored in memory: signed-in sessions expire after 2 hours of inactivity; guest sessions expire 24 hours after creation. The shared mind map cache is persisted to `backend/data/video_cache.json` and expires after 24 hours.
- One backend worker only (in-memory session store); use Redis/DB to scale horizontally.
- Deleting nodes is not implemented: the AI owns structure, so a wrong branch is fixed by renaming it or by improving the prompt.
- Saved projects, drafts and their notes/pins live in PostgreSQL per account. Guest drafts are browser-local and expire 24 hours after creation. Automatically generated maps may be shared through the 24-hour video cache, but guest edits are not written back to it.
- Sharing has three modes: private, anyone with the link, or only invited emails. Anonymous visitors can only read; editing always needs a signed-in account.
- A share link has its own role (`viewer`/`editor`), and invited members can be given a stronger role than the link. Turning sharing off clears the slug, so old links never come back; rotating creates a new one.
- Realtime collaboration reuses one live session per project and the existing SSE stream. Conflicts are last-write-wins per edit; there is no presence cursor, CRDT or offline merge yet.
- Only the owner can rename the project, change sharing, invite people or delete it. Editors can change the map; viewers cannot write.
- Live sessions and SSE buffers are still per process, so realtime collaboration across multiple backend workers needs Redis pub/sub.
- A project stores a copy of its transcript, so the same lecture saved twice uses roughly twice the space. Deleted projects remain in Trash for 30 days; account deletion is permanent.
- Account emails go through SMTP when `EMAIL_BACKEND=smtp`; the default `log` backend writes the link to the backend log so local development needs no mail server. `DEBUG_EMAIL_LINKS=true` additionally returns links for authenticated verification/email-change requests (never enable it publicly; password-reset links are never returned).
- Password reset links expire after 1 hour, email-change links after 1 hour, verification links after 24 hours. Issuing a new link invalidates the previous one for that purpose.
- Rate limits and daily AI quotas live in memory, so they are per process and reset on restart. A multi-worker deployment needs Redis (or an edge limiter) before the counters are shared.
- Account deletion is permanent: there is no trash or grace period. The confirmation step exists to prevent accidents, not to allow recovery.
- Privacy, Terms and Contact are template pages; review the copy and set `VITE_CONTACT_EMAIL` before launch.
- `scripts/backup-db.sh` writes local dumps only. Off-site copies, encryption and retention are left to the deployment environment.
- Changing the email address requires the current password for password accounts and a click on the link sent to the new address; confirming it revokes every session, so all devices sign in again with the new address.
- Refresh tokens are registered server-side, so logout, password changes, password resets and email changes revoke them. Access tokens remain stateless and stay valid until they expire (15 minutes), so a copied access token is not revoked immediately.
- Captions use the video's available original-language track. The server-side
  `youtube-transcript-api` client can still be rate-limited or blocked by
  YouTube; upload an `.srt` or `.vtt` file as a fallback.
- Playback and caption extraction are independent: some videos cannot be
  embedded because of owner settings, privacy, age, or region restrictions.
  Those videos must be opened on YouTube; the app cannot override those rules.
- The official [YouTube captions API](https://developers.google.com/youtube/data/reference/rest/v3/captions/list)
  requires OAuth, and
  [downloading a caption track](https://developers.google.com/youtube/data/reference/rest/v3/captions/download)
  requires permission to edit that video. It is not a general API for fetching
  captions from arbitrary public videos.
- AI usage costs and rate limits apply.
