# Content sources

ADR 0021 separates **study** from **sharing**. These files only decide what may
be shared; they never block private study.

| File | Purpose | Editable by hand |
|---|---|---|
| `channels.todo.txt` | one channel URL/handle/`UC…` id or video URL per line; input to the resolver | yes |
| `channels.candidates.yaml` | researched channels, with `status` and `recommended_scope`; input to the audit tool | yes |
| `approved_channels.yaml` | the publishing list — only entries that passed review | yes, but keep the schema |

`channels.candidates.yaml` is not permission. Moving an entry to
`approved_channels.yaml` is the approval, and every entry there needs
`approved: YYYY-MM-DD` and a short `note` explaining why it is trusted.

## The three commands

From the repository root, with `YOUTUBE_DATA_API_KEY` already exported in the
shell (the tools never read `.env`):

```bash
# 1. Resolve handles/URLs into stable channel ids. Dry run: prints YAML.
backend/venv/bin/python backend/tools/resolve_channels.py \
  --topic "mathematics" \
  --note "Owner review 2026-12-10"

# 2. Check the technical gates on the research file. Reads only.
backend/venv/bin/python backend/tools/audit_channels.py \
  --input content/channels.candidates.yaml \
  --region VN

# 3. Write the approved file only after the manual review.
backend/venv/bin/python backend/tools/resolve_channels.py \
  --topic "mathematics" \
  --note "Owner review 2026-12-10" \
  --write
```

`audit_channels.py` reports one of:

- `PASS_CHANNEL` — all sampled videos pass the technical gates; still needs the
  owner to watch three videos by hand.
- `VIDEO_ONLY` — the channel is mixed or too short on average; approve only the
  listed clean video ids under `videos:`.
- `REJECT` — fewer than three clean samples, a missing channel, or too few
  uploads. Do not list it.

The tool checks: existence, made-for-kids, at least five uploads, public /
embeddable / processed / not live, region `VN`, caption ratio ≥ 90% of the
latest 20, median duration ≥ 8 minutes. It does **not** judge whether the
content is accurate, suitable or safe — that is the manual review.

## Demo videos with confirmed captions

These were checked on 2026-12-10 through the same `fetch_transcript` path the app
uses, so they should open without an API key. Prefer the shorter ones for a
live demo; the long ones are there to show a full lecture. They are **not**
approved for sharing — under ADR 0021 they open as `unverified` and the share
button stays disabled.

| Channel | Video | Length | Captions |
|---|---|---|---|
| 3Blue1Brown | `zqzk43bSdDI` | 13m | English, manual |
| Computerphile | `2xupbb_ULxg` | 11m | English, auto |
| CrashCourse | `fMvfOWalNKE` | 16m | English, manual |
| Mathologer | `rUiulWItECQ` | 36m | English, manual |
| StatQuest | `v7PUWJPqXWo` | 38m | English, auto |
| IELTS Advantage | `NPpwO3oGHAo` | 17m | English, auto |
| freeCodeCamp.org | `mIIqpQvEkH8` | 3h | English, auto |

Paste `https://www.youtube.com/watch?v=<id>` into the app. Captions can change
or be removed by the uploader; if one fails, pick another row rather than
changing the gate.

## Schema of `approved_channels.yaml`

```yaml
version: 1
channels:
  - id: UCxxxxxxxxxxxxxxxxxxxxxx   # 24 chars, starts with UC
    name: "Channel name"           # for reviewers only, never matching
    topic: "mathematics"
    approved: 2026-12-10
    note: "Why this channel is trusted; sample video ids; reviewer."
videos:
  - id: xxxxxxxxxxx                # 11 chars
    channel: UCxxxxxxxxxxxxxxxxxxxxxx
    topic: "mathematics"
    approved: 2026-12-10
    note: "Single lecture on a mixed channel."
subtitle_sha256: []                # only for uploaded .srt/.vtt you want to share
```

Rules:

- channel `id` is the only channel field used for matching; a rename must not
  break or extend an approval;
- a channel approval covers its future videos, so use `videos:` when the
  channel is mixed or may change format;
- `subtitle_sha256` is the digest of normalised cue text, never the uploaded
  bytes;
- duplicate ids across allow and block lists are a review error.
