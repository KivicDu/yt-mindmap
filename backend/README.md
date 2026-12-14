# Backend

FastAPI backend for real-time YouTube mind map generation.

## Setup

1. Create virtual environment:
```bash
python -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate
```

2. Install dependencies:
```bash
pip install -r requirements.txt
```

3. Copy environment variables:
```bash
cp .env.example .env
# Add your GEMINI_API_KEY (and optionally GEMINI_MODEL)
# Add DATABASE_URL and JWT_SECRET_KEY for accounts (see below)
```

4. Create the PostgreSQL database (once):
```bash
brew services start postgresql@18
psql -h 127.0.0.1 -d postgres -c "create role ytmindmap with login password 'ytmindmap';"
psql -h 127.0.0.1 -d postgres -c "create database ytmindmap owner ytmindmap;"
```

5. Run the server:
```bash
# From the repository root: starts Postgres if needed, migrates, then serves.
./scripts/dev-backend.sh
# Or do the steps yourself:
./venv/bin/alembic upgrade head
uvicorn main:app --reload --port 8001 --host 127.0.0.1
```

API docs: http://127.0.0.1:8001/docs

### Production configuration

Set `APP_ENV=production` (or `staging`) and a unique `JWT_SECRET_KEY` of at
least 32 characters. The app **refuses to boot** if the environment is missing,
the key is short, or it starts with `dev-`, `test-` or `example-`. The fallback
values in `docker-compose.yml` are local-only; leaving `APP_ENV` unset keeps the
app in development mode even when the container is public. Local development
needs neither override: it defaults to `APP_ENV=development`.

## Endpoints

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/` | Health check |
| GET | `/healthz` | Session count, cache size, model name, token totals (Docker healthcheck) |
| POST | `/transcript` | Fetch captions from a URL, parse an uploaded `.srt`/`.vtt`, or queue ASR when captions are absent (ADR 0012) |
| GET | `/transcript/asr/{job_id}` | Poll an ASR job (owner only) |
| DELETE | `/transcript/asr/{job_id}` | Cancel an ASR job (owner only) |
| GET | `/stream/{session_id}` | SSE stream of mind map updates |
| POST | `/update-map` | Process newly watched content, merge new nodes into the tree, return the full tree |
| PATCH | `/node` | Rename, note or pin one node; returns the full tree and emits a `node_edit` SSE event |
| POST | `/api/auth/register` | Create an account (email, password, display name); sets the refresh cookie |
| POST | `/api/auth/login` | Email + password login; sets the refresh cookie |
| POST | `/api/auth/refresh` | Rotate the refresh cookie and return a short-lived access token |
| POST | `/api/auth/logout` | Clear both session cookies |
| GET | `/api/auth/me` | Current user (requires `Authorization: Bearer <access token>`) |
| GET | `/api/auth/providers` | Which OAuth providers have credentials configured |
| GET | `/api/auth/google` · `/api/auth/github` | Start OAuth: `302` to the provider (or back to `/login` with an error code) |
| GET | `/api/auth/{provider}/callback` | OAuth callback; sets the session cookies and redirects to `/dashboard` |

Password auth returns a short-lived access token in the body while the refresh
token lives in an HttpOnly cookie. OAuth uses the same cookies, so the SPA
restores the session the same way after a redirect. Google/GitHub setup is in
[docs/auth-oauth.md](../docs/auth-oauth.md).

## Tests

```bash
pip install -r requirements-dev.txt
ruff check .
pytest
```

`pytest.ini` adds the backend directory to the import path, so tests run from
this folder without installing the package. Visual-check and ASR tests use a
fake HTTP client and a fake Gemini client; no test opens a socket or constructs
a real provider client. Run with `EMAIL_BACKEND=log pytest` so mail delivery is
never attempted during the suite.

## Audio fallback (ADR 0012)

`ASR_ENABLED` is `false` by default. When a video has no caption track at all,
enabling it lets signed-in users ask IVAN to listen to the audio: `yt-dlp`
downloads it, `ffmpeg` converts it to mono 16 kHz mp3, and Gemini returns
timestamped cues. The job runs in the background (`202` + polling), is limited
to 3 videos/day/user and 3 hours/video, and its cues are cached per video so a
repeat view costs nothing. The content gate still runs first, so a blocked
video can never become an audio job.

Local runs need `ffmpeg` on `PATH` (`brew install ffmpeg`) and the `yt-dlp`
Python package from `requirements.txt`; the Docker image installs both. See
[docs/adr/0012-audio-fallback-asr.md](../docs/adr/0012-audio-fallback-asr.md)
for the boundaries and rollout decision, and `.env.example` for the `ASR_*`
settings. Migration `0013_asr_fallback` adds the `video_transcripts` table and
`projects.transcript_source`; run `alembic upgrade head` before enabling.

## Content gate

`CONTENT_POLICY=enforce` is the default. Under ADR 0021 study is open: an
unapproved source plays with the `unverified` label, while only a source the
owner listed is `verified` and shareable. Channel ids
(`CONTENT_ALLOW_CHANNEL_IDS`) are the primary key; video ids are the exception
for a mixed channel, and channel names remain a weaker legacy fallback. Set
`CONTENT_STUDY_REQUIRE_ALLOWLIST=true` to restore ADR 0019's closed door;
`CONTENT_REQUIRE_ALLOWLIST` is read as a deprecated alias for one release. A
subtitle file is a text-only private source and is shareable only when the
SHA-256 of its normalised cues is allowlisted. Uploads are scanned offline by
`subtitle_guard`; see [docs/product-scope.md](../docs/product-scope.md) for the
Vietnamese edge cases and the limits.

The owner-side tools live in `backend/tools/`:
`resolve_channels.py` turns `content/channels.todo.txt` into
`content/approved_channels.yaml`, and `audit_channels.py` checks the technical
hard gates on `content/channels.candidates.yaml`. Both read the Data API key
from the process environment and never open `.env`.

## Content gate visual check

`CONTENT_VISUAL_CHECK_ENABLED` is `false` by default. The classifier is a reject
signal on unverified open-study sources, never a verification step; when the
visual flag is on, `/transcript` can sample a few bounded public JPEGs
(thumbnail, three spread-out frames, up to two storyboard sheets) and pass them
to the same classifier call. Failures degrade to text-only. A classifier
`lecture` verdict never counts as verification, and cache entries include a
digest of the sampled images.

## Sourced node context (ADR 0020)

`ENTITY_CONTEXT_ENABLED=false` by default. When the owner turns it on, the node
drawer can ask `/api/entities/context` for a short Wikipedia extract; the
request only happens after an explicit `Tra bối cảnh` click and only for an
exact title match in a whitelisted language edition. Accents are significant
(`Huế` is the city, `hue` is not), a disambiguation page is rejected, and a
miss, timeout or spent budget all return `{"entity": null}` so the drawer shows
nothing. Cards are cached in memory (24 h positive, 1 h negative), capped at
2 000 upstream fetches/day, and attributed CC BY-SA 4.0; nothing is stored in
PostgreSQL and nothing is exported with the map.

## Layout

| File | Responsibility |
|------|----------------|
| `main.py` | App wiring, sessions, cache, endpoints |
| `ai_engine.py` | Gemini client (`google-genai`), retry policy, prompt, payload parsing, token accounting, error logging |
| `node_tree.py` | Node ids, normalisation, merge/dedupe, note/label edits, Markdown projection + legacy parse |
| `chunking.py` | Pure seek/chunk rules (no FastAPI import) |
| `subtitles.py` | `.srt` / `.vtt` parser |
| `app/services/subtitle_guard.py` | ADR 0019: offline Vietnamese text scan + cue digest for uploads |
| `app/services/entity_context.py` | ADR 0020: exact-title Wikipedia context, cached and budgeted |
| `transcript.py` | YouTube captions fetcher (`TranscriptResult` carries manual/auto provenance) |
| `asr.py` | ADR 0012: audio download, Gemini transcription, defensive cue parsing |
| `app/services/asr_jobs.py` | In-memory ASR job store, concurrency limit, cancel and TTL sweep |
| `app/models/video_transcript.py` | Shared per-video transcript cache |
| `app/services/video_visuals.py` | Bounded, best-effort JPEG sampling for the content classifier |
| `app/` | Accounts: settings, SQLAlchemy session, `User` model, auth/OAuth routes, services |
| `alembic/` | Database migrations (`alembic upgrade head`) |
| `tests/` | Unit + API tests |

## Notes

- Sessions are kept in memory (`sessions` dict) and are lost on restart; the
  per-video map cache is persisted to `data/video_cache.json`.
- A session stores the map as a node tree (`nodes`); `markdown` is generated from
  it with `node_tree.tree_to_markdown`. Caches written before the tree existed
  have no `nodes` and are re-parsed from Markdown on restore.
- User state (`note`, `pinned`, `aliases`) lives on the node and is preserved
  when the AI merges new children in. `PATCH /node` keeps it in the live session
  (and in the project row for signed-in users), but `strip_private_fields()`
  removes `note`/`pinned` before the tree is written to the shared, video-keyed
  cache — otherwise one visitor's note would show up in another's map.
- `GEMINI_BASE_URL` can point the AI client at a mock or proxy, which is how
  tests exercise the AI path without calling Google.
- `.env` is loaded before `ai_engine` is imported so the API key is available at startup.
- Gemini calls use the `google-genai` SDK (the older `google-generativeai` package is
  end-of-life). `response_mime_type="application/json"` makes the model return JSON
  directly, and `GEMINI_THINKING_BUDGET` (default `0`) keeps updates fast and cheap.
- `ALLOWED_ORIGINS` accepts a comma-separated list and overrides the built-in
  localhost origins.
- Accounts live in PostgreSQL (`users` table, migration `0001_users`); the
  mind-map session/cache layer still lives in memory + `data/video_cache.json`.
- Tests run auth against an in-memory SQLite database injected through
  `app.dependency_overrides[get_db]`. SQLite is a test double only; the runtime
  database is always PostgreSQL.
- Passwords are hashed with `bcrypt` directly (not passlib, which depends on the
  `crypt` module removed in Python 3.13). Tokens are signed with PyJWT.
- OAuth routes redirect instead of returning JSON, including on failure, so the
  browser always ends up back on `/login` with a short `error` code.
- `Dockerfile` runs as a non-root user and exposes `/healthz` as a container
  healthcheck.
