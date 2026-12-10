# ADR 0021 — Study is open, sharing is approved

## Status

Accepted 2026-12-09 — supersedes ADR 0019. ADR 0019 stays in the log as the
record of the single closed gate this replaces.

Implementation status: the two-tier gate, the search tier labels and the
owner-side tools (`resolve_channels.py`, `audit_channels.py`) ship in this
branch. The YAML-to-environment loader, the schema validator in CI and the
weekly suggestion job are follow-ups listed under Tests; until they land, the
owner exports `content/approved_channels.yaml` by hand at deploy.

## Context

ADR 0019 made approval a precondition for opening a source. It fixed the real
problem — a classifier pretending to be a gate — but it answered one question
for two different situations:

- *May I study this video privately?*
- *May this become a public page anyone can open?*

Those are not the same act. Private study is the learner watching a lecture
they could already watch on YouTube. Sharing publishes a page, a title, and
metadata under this product's name. ADR 0019 treated both as publication, so
the allowlist became a door to the workspace. In practice the list stayed
empty and the product refused every source the owner had not hand-listed,
including lectures they were entitled to study that afternoon.

Maintaining a complete list before the first useful session is backwards. The
list only becomes valuable when it decides *what may be published*, which is a
small, deliberate set the owner can curate over time. The gate should ask two
questions, not one.

The risks that made ADR 0019 strict are still real, and each gets its own
control rather than a shared door:

- provider cost per video — already bounded by quota, cache and the default-off
  ASR;
- harmful uploads — the deterministic subtitle scanner;
- unsuitable public content — the sharing gate.

## Decision

### Two tiers: study and share

`evaluate()` keeps one verdict but callers read two different permissions:

| tier | who sees it | what it requires |
| --- | --- | --- |
| **study** | the signed-in owner and collaborators | source is not blocklisted; captions exist |
| **share** | anyone with the link | `verified` is true and `CONTENT_SHARE_REQUIRE_VERIFIED` is on |

- Study is **open by default** for public YouTube sources. A source that is not
  on the allowlist is labelled `unverified` and still plays.
- `verified` keeps its ADR 0019 meaning: it is true only for an `allowlist:*`
  match. The classifier, title heuristics and caption length can never produce
  it.
- `CONTENT_STUDY_REQUIRE_ALLOWLIST` defaults to `false`. Setting it to `true`
  restores ADR 0019's closed door for owner-only or air-gapped deployments.
  `CONTENT_REQUIRE_ALLOWLIST` stays readable as a deprecated alias for one
  release so an existing deployment does not silently change behaviour.
- Blocklists run first and deny study outright. A blocked source never reaches
  the caption client, the cache or the AI, exactly as before.
- Uploaded `.srt`/`.vtt` files remain private text: the scanner still runs, a
  study session still needs no video identity, and sharing still needs the
  owner's subtitle hash. Uploads do not become public just because study is
  open.
- The AI classifier remains an opt-out **reject** signal. It is not on the
  default path and cannot verify anything.

The trade-off is explicit: the product is no longer a curated corpus. It is a
private study tool that can open a lecture-like video and refuses only what the
owner blocklisted or the scanner catches. Publication stays curated.

### Search stops hiding what study allows

`/api/youtube/search` no longer drops unapproved results. Dropping them made
sense when the list was a door; with an open study tier it would hide sources
the learner can already open by pasting the link. Every result is evaluated and
returned with its tier:

- blocklisted results are dropped;
- an allowlisted result is marked `verified`;
- everything else is marked `unverified`, with no "likely" or "unknown" guess.

Quota rules stay unchanged (100 units per `search.list`, 1 per `videos.list`,
shared daily cap). The old rule "empty allowlist spends zero units" is removed
because the allowlist no longer decides whether search works. The existing
search limits and `maxResults` remain the cost bound.

### Removal demotes, it does not delete

Removing a channel or video from the allowlist makes existing projects
`unverified`:

- the owner and collaborators can still open and study the map;
- public share links return 404, and the title disappears from share metadata;
- the project keeps its provenance so re-approving restores sharing without
  rebuilding anything.

The ADR 0019 branch that keeps `allowlist:legacy` verified for rows written
before provenance existed remains, but only for those rows. It cannot grow.

### One file the owner edits

The approved list lives in `content/approved_channels.yaml`, reviewed like
code. The file is the source of truth; no admin screen or click-to-approve
button is added.

```yaml
version: 1
channels:
  - id: UCYO_jab_esuFRV4b17AJtAw
    name: 3Blue1Brown
    topic: mathematics
    approved: 2026-12-09
    note: Essence of linear algebra and calculus series
videos:
  - id: WUvTyaaNkzM
    channel: UCYO_jab_esuFRV4b17AJtAw
    topic: mathematics
    approved: 2026-12-09
    note: Single lecture on an otherwise mixed channel
subtitle_sha256:
  - 0f1c…64 hex characters…
```

Rules:

- `channels[].id` is the stable `UC…` key and the only channel field used for
  matching. `name` is for the reviewer; a rename must not break or extend an
  approval.
- `videos[].id` is the exception for a mixed channel, not the normal path.
  Approving a channel covers its future videos.
- `subtitle_sha256` matches the digest of normalised cue text, never the
  uploaded bytes.
- Every entry carries a `topic`, an `approved` date and a short `note`, so the
  review explains why the source is trusted.
- CI validates the schema: id shapes (`UC…` 24 chars, video id 11 chars,
  SHA-256 64 hex), duplicate ids across allow and block lists, dates, and
  unknown keys.

At deploy time a small loader exports the file into the existing environment
variables (`CONTENT_ALLOW_CHANNEL_IDS`, `CONTENT_ALLOW_VIDEO_IDS`,
`CONTENT_ALLOW_SUBTITLE_SHA256`). The runtime keeps reading environment
variables only — no YAML parser in the request path, no reload endpoint, and
one restart to apply a review. Channel names are not exported for matching;
only the documented legacy `CONTENT_ALLOW_CHANNELS` variable still reads names.

### A weekly job suggests, it never approves

A scheduled GitHub Actions job (Mondays 03:00 UTC, plus manual dispatch) looks
for candidate channels so the owner does not have to browse YouTube by hand:

- it uses only the server-side Data API key; no scraping, no AI call;
- its queries come from the `topic` values already in the YAML, capped at
  10 `search.list` calls per run (1,000 units) plus at most 100
  `channels.list`/`videos.list` samples (≤100 units), recorded in the report;
- it skips ids already approved, blocklisted, or suggested in the last 30 days;
- it writes a Markdown table — channel id, name, topic, sample lecture, recent
  video count, reason — as a workflow artifact and one rolling issue;
- it never edits `approved_channels.yaml`, never opens an auto-approval PR and
  never writes to the database.

Approval remains a human edit to the YAML followed by review. The job is
advice, not a second gate.

### The UI states provenance without nagging

- The workspace source row shows `Chưa xác minh` / `Unverified` as quiet text
  for a source that studies but cannot be shared. No modal, no repeated banner,
  no badge or score.
- The share dialog stays disabled for an unverified source and says why in one
  sentence. There is no "request approval" button; approval is the owner's
  review of the YAML.
- Search results show the same two states, not a confidence meter.

## Tests

- `tests/test_content_policy.py` — open study by default, blocklist
  precedence, `verified` only for allowlist matches, sharing gate, and the
  `CONTENT_STUDY_REQUIRE_ALLOWLIST=true` closed mode.
- `tests/test_content_gate.py` — unapproved paste studies and cannot share,
  removal demotes a project, legacy rows still cannot grow.
- `tests/test_youtube_search.py` — tiers on results, blocked results dropped,
  quota caps respected with an empty allowlist.
- `tests/test_audit_channels.py` — fixture Data API responses, no network,
  caption ratio, median duration, region/embeddable gates and verdicts.
- `tests/test_approved_channels.py` — YAML loader and validator (planned).
- `tests/test_allowlist_suggestions.py` — weekly suggestion job (planned).
- Frontend — unverified status text and the disabled share explanation
  (follow-up; the search type already carries `unverified`).

## Consequences

- The owner can study a lecture immediately and still publish only what they
  approved. The allowlist becomes a publishing list, which is small by design.
- Private study can include material the owner never reviewed. The blocklist
  and the upload scanner are the only filters, and both are explicit choices.
- Search spends API quota even when the allowlist is empty; the existing caps
  and bounded result count keep that predictable.
- Removing an entry no longer strands the learner's own maps; it unpublishes
  them.
- Reviewing proposals is a recurring chore. The weekly job keeps the queue
  short and the YAML review small.
- A deployment that wants the old behaviour sets
  `CONTENT_STUDY_REQUIRE_ALLOWLIST=true`; nothing is silently loosened.
