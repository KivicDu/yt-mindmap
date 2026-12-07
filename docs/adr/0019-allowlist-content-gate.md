# ADR 0019 — The allowlist is the content gate

## Status

Accepted 2026-12-07 — replaces the layer-1/layer-2 gate in ADR 0016 and the
upload path in ADR 0012 where they disagree with this one.

## Context

The original content gate guessed. A short video with a lecture-ish title was
"likely", a mismatched one was "unknown", and the learner could still open it.
A small AI call then tried to confirm the guess. That is a classifier wearing a
gate's clothes: it fails open by design, it costs a provider call per video, and
it cannot answer the question the owner actually asked — *may this source be
used at all?*

The product is a private study tool for an owner's approved lectures, not a
general YouTube client. So the gate should be a permission, not a prediction.

There are three entry points, and all three must obey the same rule:

1. Paste a YouTube link.
2. Pick a search result.
3. Upload a `.srt`/`.vtt` file (text only; there is no video payload).

Reopening a saved project is a fourth: a project is not a permission slip. If a
channel is removed from the allowlist, its maps must stop playing.

## Decision

### One allowlist, checked by the server

`CONTENT_REQUIRE_ALLOWLIST` defaults to **true**. When it is true, a source is
usable only if the owner has approved it in configuration:

| key | matches |
| --- | --- |
| `CONTENT_ALLOW_CHANNEL_IDS` | the channel's stable `UC…` id — primary key |
| `CONTENT_ALLOW_CHANNELS` | channel display name — legacy fallback, renames break it |
| `CONTENT_ALLOW_VIDEO_IDS` | one 11-char video id — the exception for a mixed channel |
| `CONTENT_ALLOW_SUBTITLE_SHA256` | SHA-256 of the normalised cue text |

The matching blocklists (`CONTENT_BLOCK_*`) run first and always win.

Channel ids are primary because a channel can rename itself; a name match is a
compatibility path for existing deployments, not the recommended key. A channel
with only one or two lecture videos does **not** need to be allowlisted whole:
add those video ids instead.

An empty allowlist is not "allow everything". It is a closed list with nothing
in it, so the gate refuses and says so (`allowlist_not_configured`) before any
caption, cache or AI work happens.

### Verified means approved, never guessed

`Decision.verified` is true only for an allowlist match (`allowlist:*`). The
classifier and the old title/length heuristics can no longer promote a video.
Layer 3 (public sharing, `sharing_service.shareable`) therefore means "the owner
approved this source", not "a model thought it looked like a lecture".

### Layer 2 is an opt-out, not a second opinion

The AI classifier is reachable only when the owner explicitly sets
`CONTENT_REQUIRE_ALLOWLIST=false`, and it is skipped for uploads. In that mode
it may still **reject** an obvious non-lecture, but a `lecture` verdict leaves
the source `unverified`: it cannot become shareable proof.

### Search only returns approved sources

`/api/youtube/search` runs the same `evaluate()` on every Data API result and
drops the rest. A result the learner cannot open is noise, not a suggestion.
The `StudyFit` contract shrinks to the single value `approved`; the "likely"
and "unknown" badges are gone. If no allowlist is configured the endpoint
answers `unavailable` without spending a single search unit (100 units per
`search.list`, 1 per `videos.list`).

### Paste is rejected before captions

`/transcript` resolves the video id, fetches oEmbed, and resolves the channel id
with one `videos.list` call (1 unit, charged to the same daily cap) when a Data
API key exists. The gate runs on that identity **before** `fetch_transcript`. A
blocked or unapproved video never reaches the transcript client, the session
store or the cache.

With no API key, channel-id allowlisting cannot be resolved for a pasted link;
the link then relies on a video-id or legacy channel-name match. That is a
known limitation, not a silent allow: the gate still refuses what it cannot
match.

### Uploads are private text, not video

A `.srt`/`.vtt` file has no video to identify and no player to drive. Parsing it
produces cues only, so:

- the session stores **no video id** and the workspace shows no player;
- the text is scanned by a deterministic, offline scanner
  (`subtitle_guard.scan`) with no provider call;
- the file is private by default; it is shareable only when the digest of its
  normalised cues appears in `CONTENT_ALLOW_SUBTITLE_SHA256`.

The digest is SHA-256 of the normalised cue text, never of the uploaded bytes,
so re-saving the same cues with different line endings or whitespace still
matches the owner's approval. `DIGEST_VERSION` is part of the input, so a change
to normalisation invalidates old approvals instead of silently keeping them.

### The scanner handles Vietnamese, not English word lists

`subtitle_guard` normalises Unicode, case and leetspeak, then separates hard
phrases (unambiguous harms) from soft ones (words with innocent everyday uses:
*giết thời gian*, *đá bóng*, *bom tấn*, *hack não*, *hiếp đáp*, *cái nghiện…*).
A soft word is blocked only when the surrounding window reads as an instruction,
and protective or negated context (*phòng chống*, *không*, *luật về*) excuses
it. A harm instruction inside an "allow" sentence still blocks. Findings carry
a rule id and a cue index, never the sensitive text, so logs stay clean.

The scanner is a floor, not a classifier: the owner still approves the hash.

### Reopening is a fresh gate pass

`Project` now stores `video_author`, `video_channel_id` and `subtitle_sha256`
alongside the existing verdict (migration `0015`). Reopening re-runs the gate:

- a YouTube project re-checks channel id / video id / author;
- an uploaded project re-scans its cues and re-checks the stored digest;
- a row saved before provenance existed (`content_verified` but no stored
  identity) keeps its old verdict under `allowlist:legacy` rather than losing
  the map. Every row written from now on carries enough data to be re-checked,
  so this branch cannot grow.

### Sharing stays closed by default

`CONTENT_SHARE_REQUIRE_VERIFIED` remains true and `shareable()` still reads
`content_verified`. Unverified projects answer 404 on the public share page and
their title never appears in share metadata. Uploaded files start unverified.

## Tests

- `tests/test_content_policy.py` — allowlist closure, channel/video/hash keys,
  blocklist precedence, no-metadata failure, policy-off behaviour.
- `tests/test_content_gate.py` — preflight rejection, search-channel paste,
  upload scan, hash approval, reopen demotion, legacy rows.
- `tests/test_subtitle_guard.py` — Vietnamese ambiguity, protective context,
  negated instructions, leetspeak, digest stability.
- `tests/test_youtube_search.py` — only approved results, no quota spend when
  the allowlist is empty.
- Frontend: `youtubeSearch` types and the source picker copy.

`conftest.py` still forces `CONTENT_POLICY=off` for the general API suite, so
unrelated tests keep their old behaviour; the gate has its own enforced
fixtures. Real Data API calls remain unverified until the owner supplies a key.

## Consequences

- The owner must maintain allow/block lists. That is the feature: permission is
  explicit and auditable in configuration, not inferred per video.
- Search is less broad — it can only surface what is already approved. The
  paste box is the escape hatch when a source is approved by video id.
- A legacy deployment with no channel ids gets weaker matching until it adds
  them; channel names still work in the meantime.
- The AI classifier is no longer on the default path, removing a provider cost
  from every video load.
- Removing an entry from the allowlist can make existing maps unopenable. That
  is intended, and it is why the legacy grandfather branch exists only for rows
  that predate provenance.
