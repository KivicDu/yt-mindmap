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
latest 20, median duration ≥ 8 minutes, and at most 10% shorts/clips. It does
**not** judge whether the content is accurate, suitable or safe — that is the
manual review.

## Strict rules for a channel id

The unit of approval is the stable channel id (`UC…`, 24 characters). A display
name, handle, avatar or video title is never permission: all three can change.

### 1. Get the real id, never guess it

| You have | One call | You get |
|---|---|---|
| `/@handle` | `channels.list?part=id&forHandle=@handle` | `items[0].id` |
| a video URL | `videos.list?part=snippet&id=<video>` | `snippet.channelId` |
| `/channel/UC…` | copy, then verify with `channels.list?part=id&id=UC…` | the same id |

Never copy a `UC…` out of a title, description or comment. If the id does not
resolve with `channels.list`, it is not a channel id.

### 2. Hard gates: all must pass for channel scope

| # | Gate | Pass condition |
|---|---|---|
| 1 | Channel is real | `channels.list` returns one item, public, `madeForKids=false` |
| 2 | Enough to sample | at least 20 uploads; fewer than 5 is an automatic reject |
| 3 | Captions exist | ≥ 90% of the latest 20 have a caption track (manual or auto; `en`/`vi` preferred) |
| 4 | Long-form | median duration of the latest 20 ≥ 8:00 |
| 5 | Not a shorts channel | ≤ 10% of the latest 20 are under 4:00 or tagged `#shorts`/`#short` |
| 6 | Clean samples | ≥ 3 videos ≥ 8:00 that are public, embeddable, processed, not live, not made-for-kids, not region-blocked in `VN`, with captions |
| 7 | No conflict | id is not already approved elsewhere and not in `CONTENT_BLOCK_CHANNEL_IDS` |

A "clean sample" is a real lecture, not a trailer, a clip, a livestream replay,
a podcast episode or a compilation. Sample the newest 20 and at least one video
from the oldest playlist you intend to rely on.

### 3. Videos that are never a sample

| Reject | Why |
|---|---|
| under 4:00, or `#shorts` / `#short` | Shorts and clips are not lectures; YouTube now allows Shorts up to 3:00 |
| trailer, teaser, announcement, channel intro | no teaching content |
| live, premiere, upcoming, replay | duration and captions are unreliable |
| made for kids | different product and legal surface |
| region-blocked in `VN`, or `embeddable=false` | the deployed app cannot play or embed it |
| no caption track | the product reads captions; ASR is off by default |
| reaction, commentary, vlog, podcast, interview clip | not a structured lesson |
| compilation, re-upload, "full course" without rights | provenance cannot be checked |
| music, gaming, news, entertainment | outside the study scope |

### 4. Channel types: channel scope, video scope or reject

| Type | Examples | Decision |
|---|---|---|
| University / course publisher | MIT OCW, CS50, Yale Courses | channel scope after the 7 gates |
| Named lecturer with structured playlists | 3Blue1Brown, Professor Leonard, Mathologer | channel scope if the latest 20 stay long-form |
| Nonprofit course publisher | freeCodeCamp.org, Khan Academy, CrashCourse | channel scope if playlists are the main format |
| Professional education org | Marginal Revolution University, StatQuest | channel scope only if the 8:00 median holds |
| Mixed channel: long lectures + shorts/vlogs | many individual educators | **video/playlist scope**; approve the listed clean ids, not the channel |
| Conference / guest-lecture channel | talks of uneven length | video scope; approve single talks |
| Shorts-first, clip, reaction, news, gaming, music | — | reject |
| Re-upload / compilation / AI-narration channel | — | reject; provenance and rights cannot be verified |

When in doubt, approve the **video**, not the channel. A channel approval covers
future uploads; a video approval does not.

### 5. What the tool cannot tell you

`audit_channels.py` answers "does the Data API say this is technically usable?"
It does not answer:

- whether the teacher is correct, clear or appropriate for the learner;
- whether auto-captions mangle formulas, names or Vietnamese;
- whether the channel has the rights to the footage;
- whether it will stay lecture-only next month;
- whether a video is safe for the learner's context.

Those need a human to watch three videos: one newest, one oldest, one from the
middle of the intended playlist.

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
