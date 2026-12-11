"""Audit candidate channels against ADR 0021's technical hard gates.

This tool answers one question: *does the Data API say this channel is safe to
put in front of the owner for a manual review?* It never approves anything and
never writes a file. A human still watches three videos and edits
``content/approved_channels.yaml``.

It reads ``content/channels.candidates.yaml`` (research) and calls, per channel:

    channels.list       part=snippet,contentDetails,status   (1 unit)
    playlistItems.list  latest 20 uploads                     (1 unit)
    videos.list         those 20 ids in one batch              (1 unit)

Gates checked automatically:

1. channel exists and is not marked made-for-kids;
2. at least five uploads;
3. every sampled video is public, embeddable, processed, not live, not
   made-for-kids, and not region-blocked;
4. at least 90% of the latest 20 videos have captions;
5. median duration is at least 8 minutes;
6. at most 10% of the latest 20 are shorts/clips: under 4 minutes, or tagged
   #shorts / #short.

A pass here is a *candidate* for channel-level approval. Any failure downgrades
the recommendation to individual videos/playlists; a channel with fewer than
three clean samples is rejected outright.

The key comes from ``YOUTUBE_DATA_API_KEY`` (``YOUTUBE_API_KEY`` also works) in
the process environment. This tool never opens ``.env`` and never prints the
key. No network call happens in the tests.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import re
import statistics
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import httpx
import yaml

CHANNELS_URL = "https://www.googleapis.com/youtube/v3/channels"
PLAYLIST_ITEMS_URL = "https://www.googleapis.com/youtube/v3/playlistItems"
VIDEOS_URL = "https://www.googleapis.com/youtube/v3/videos"
CHANNEL_ID = re.compile(r"^UC[\w-]{22}$")
VIDEO_ID = re.compile(r"^[\w-]{11}$")
DEFAULT_INPUT = Path("content/channels.candidates.yaml")
DEFAULT_MAX_UNITS = 200
SAMPLE_SIZE = 20
MIN_VIDEOS = 5
MIN_CAPTION_RATIO = 0.90
MIN_MEDIAN_SECONDS = 8 * 60
MIN_LONG_FORM_SECONDS = 4 * 60
MAX_SHORT_RATIO = 0.10
MIN_CLEAN_SAMPLES = 3
VALID_SCOPES = {"channel", "video"}


class AuditError(RuntimeError):
    """The input or an API answer cannot be used; the message is safe to print."""


@dataclass(frozen=True)
class Candidate:
    id: str
    name: str
    topic: str
    recommended_scope: str
    note: str = ""


@dataclass
class VideoCheck:
    video_id: str
    duration_seconds: int
    caption: bool
    is_short: bool = False
    issues: list[str] = field(default_factory=list)

    @property
    def clean(self) -> bool:
        return not self.issues and self.caption and self.duration_seconds >= MIN_MEDIAN_SECONDS


@dataclass
class ChannelAudit:
    candidate: Candidate
    actual_title: str | None = None
    verdict: str = "REJECT"
    reasons: list[str] = field(default_factory=list)
    caption_true: int = 0
    sample_count: int = 0
    median_seconds: float = 0.0
    clean_samples: list[str] = field(default_factory=list)
    videos: list[VideoCheck] = field(default_factory=list)

    @property
    def caption_ratio(self) -> float:
        return self.caption_true / self.sample_count if self.sample_count else 0.0

    @property
    def short_count(self) -> int:
        return sum(1 for video in self.videos if video.is_short)

    @property
    def short_ratio(self) -> float:
        return self.short_count / len(self.videos) if self.videos else 0.0

    @property
    def actual_title_matches(self) -> bool:
        if not self.actual_title:
            return False
        return _fold(self.actual_title) == _fold(self.candidate.name)


def _fold(value: str) -> str:
    return " ".join(value.casefold().split())


def parse_iso8601_duration(value: str | None) -> int:
    """``PT1H2M3S`` -> 3723; malformed values become 0."""
    match = re.fullmatch(r"PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", (value or "").strip())
    if not match:
        return 0
    hours, minutes, seconds = (int(part or 0) for part in match.groups())
    return hours * 3600 + minutes * 60 + seconds


def load_candidates(path: Path) -> list[Candidate]:
    """Read and validate the research file; unknown keys are a mistake."""
    try:
        if path.suffix.lower() == ".json":
            document = json.loads(path.read_text(encoding="utf-8"))
        else:
            document = yaml.safe_load(path.read_text(encoding="utf-8"))
    except (OSError, ValueError, yaml.YAMLError) as error:
        raise AuditError(f"cannot read {path}: {error}") from error
    if not isinstance(document, dict):
        raise AuditError("candidate file must be a mapping")
    if document.get("version") != 1:
        raise AuditError("candidate file must say version: 1")
    raw_channels = document.get("channels")
    if not isinstance(raw_channels, list) or not raw_channels:
        raise AuditError("candidate file must contain a non-empty channels list")

    allowed = {"id", "name", "topic", "status", "recommended_scope", "note"}
    known: set[str] = set()
    candidates: list[Candidate] = []
    for index, raw in enumerate(raw_channels, start=1):
        if not isinstance(raw, dict):
            raise AuditError(f"channels[{index}] must be a mapping")
        unknown = set(raw) - allowed
        if unknown:
            raise AuditError(f"channels[{index}] has unknown keys: {sorted(unknown)}")
        channel_id = raw.get("id")
        if not isinstance(channel_id, str) or not CHANNEL_ID.match(channel_id):
            raise AuditError(f"channels[{index}].id is not a UC… channel id")
        if channel_id in known:
            raise AuditError(f"duplicate channel id: {channel_id}")
        known.add(channel_id)
        name = raw.get("name")
        if not isinstance(name, str) or not name.strip():
            raise AuditError(f"channels[{index}].name is required")
        topic = raw.get("topic")
        if not isinstance(topic, str) or not topic.strip():
            raise AuditError(f"channels[{index}].topic is required")
        scope = raw.get("recommended_scope")
        if scope not in VALID_SCOPES:
            raise AuditError(
                f"channels[{index}].recommended_scope must be one of {sorted(VALID_SCOPES)}"
            )
        if raw.get("status") not in {"candidate", "rejected"}:
            raise AuditError(f"channels[{index}].status must be candidate or rejected")
        note = raw.get("note") or ""
        if not isinstance(note, str):
            raise AuditError(f"channels[{index}].note must be text")
        candidates.append(Candidate(channel_id, name.strip(), topic.strip(), scope, note))
    return candidates


class Budget:
    """One unit per Data API call; stop before overspending."""

    def __init__(self, max_units: int) -> None:
        self.max_units = max_units
        self.spent = 0

    def spend(self, units: int = 1) -> None:
        if self.spent + units > self.max_units:
            raise AuditError(f"quota budget of {self.max_units} units would be exceeded")
        self.spent += units


async def _get(client: Any, url: str, params: dict[str, str]) -> dict[str, Any]:
    try:
        response = await client.get(url, params=params)
    except Exception as error:  # noqa: BLE001 - never echo a URL that holds the key
        raise AuditError(
            f"Data API request failed ({type(error).__name__})"
        ) from None
    if getattr(response, "status_code", 200) != 200:
        raise AuditError(f"Data API answered {response.status_code}")
    payload = response.json()
    return payload if isinstance(payload, dict) else {}


def _region_issue(details: dict[str, Any], region: str) -> str | None:
    restriction = details.get("regionRestriction")
    if not isinstance(restriction, dict):
        return None
    blocked = restriction.get("blocked")
    if isinstance(blocked, list) and region in blocked:
        return f"blocked_in_{region}"
    allowed = restriction.get("allowed")
    if isinstance(allowed, list) and allowed and region not in allowed:
        return f"not_allowed_in_{region}"
    return None


def _video_check(item: dict[str, Any], region: str) -> VideoCheck:
    video_id = str(item.get("id") or "")
    status = item.get("status") if isinstance(item.get("status"), dict) else {}
    snippet = item.get("snippet") if isinstance(item.get("snippet"), dict) else {}
    details = item.get("contentDetails") if isinstance(item.get("contentDetails"), dict) else {}
    issues: list[str] = []
    if status.get("privacyStatus") != "public":
        issues.append(f"privacy={status.get('privacyStatus')}")
    if status.get("embeddable") is False:
        issues.append("embeddable=false")
    if status.get("madeForKids") is True:
        issues.append("madeForKids=true")
    if status.get("uploadStatus") not in {None, "processed"}:
        issues.append(f"uploadStatus={status.get('uploadStatus')}")
    if snippet.get("liveBroadcastContent") not in {None, "none"}:
        issues.append(f"live={snippet.get('liveBroadcastContent')}")
    region_issue = _region_issue(details, region)
    if region_issue:
        issues.append(region_issue)
    duration_seconds = parse_iso8601_duration(details.get("duration"))
    title = str(snippet.get("title") or "").casefold()
    is_short = (
        duration_seconds < MIN_LONG_FORM_SECONDS
        or "#shorts" in title
        or "#short" in title
    )
    return VideoCheck(
        video_id=video_id,
        duration_seconds=duration_seconds,
        caption=str(details.get("caption", "false")).lower() == "true",
        is_short=is_short,
        issues=issues,
    )


async def audit_channel(
    candidate: Candidate,
    *,
    key: str,
    client: Any,
    budget: Budget,
    region: str = "VN",
) -> ChannelAudit:
    """Check one channel; one API unit per list call."""
    audit = ChannelAudit(candidate)

    budget.spend()
    channel_payload = await _get(
        client,
        CHANNELS_URL,
        {
            "part": "snippet,contentDetails,status",
            "id": candidate.id,
            "key": key,
        },
    )
    items = channel_payload.get("items") or []
    if not items:
        audit.reasons.append("channel id does not exist")
        return audit

    channel = items[0]
    snippet = channel.get("snippet") if isinstance(channel.get("snippet"), dict) else {}
    content = (
        channel.get("contentDetails") if isinstance(channel.get("contentDetails"), dict) else {}
    )
    status = channel.get("status") if isinstance(channel.get("status"), dict) else {}
    audit.actual_title = snippet.get("title") if isinstance(snippet.get("title"), str) else None
    if status.get("madeForKids") is True:
        audit.reasons.append("channel madeForKids=true")
    uploads = (content.get("relatedPlaylists") or {}).get("uploads")
    if not isinstance(uploads, str) or not uploads:
        audit.reasons.append("channel has no uploads playlist")
        return audit

    budget.spend()
    playlist_payload = await _get(
        client,
        PLAYLIST_ITEMS_URL,
        {
            "part": "contentDetails",
            "playlistId": uploads,
            "maxResults": str(SAMPLE_SIZE),
            "key": key,
        },
    )
    video_ids: list[str] = []
    for item in playlist_payload.get("items") or []:
        if not isinstance(item, dict):
            continue
        details = item.get("contentDetails") if isinstance(item.get("contentDetails"), dict) else {}
        video_id = details.get("videoId")
        if isinstance(video_id, str) and VIDEO_ID.match(video_id):
            video_ids.append(video_id)
    audit.sample_count = len(video_ids)
    if len(video_ids) < MIN_VIDEOS:
        audit.reasons.append(f"only {len(video_ids)} uploads found; need {MIN_VIDEOS}")
        return audit

    budget.spend()
    videos_payload = await _get(
        client,
        VIDEOS_URL,
        {
            "part": "snippet,contentDetails,status",
            "id": ",".join(video_ids),
            "key": key,
        },
    )
    for item in videos_payload.get("items") or []:
        if isinstance(item, dict) and VIDEO_ID.match(str(item.get("id") or "")):
            audit.videos.append(_video_check(item, region))

    audit.caption_true = sum(1 for video in audit.videos if video.caption)
    durations = [video.duration_seconds for video in audit.videos if video.duration_seconds]
    audit.median_seconds = statistics.median(durations) if durations else 0.0
    audit.clean_samples = [video.video_id for video in audit.videos if video.clean][:5]

    if not audit.videos:
        audit.reasons.append("videos.list returned no usable videos")
        return audit
    broken = [video for video in audit.videos if video.issues]
    if broken:
        first = broken[0]
        audit.reasons.append(
            f"{len(broken)}/{len(audit.videos)} videos fail a technical gate "
            f"(first: {first.video_id} {', '.join(first.issues)})"
        )
    if audit.caption_ratio < MIN_CAPTION_RATIO:
        audit.reasons.append(
            f"captions {audit.caption_true}/{audit.sample_count} "
            f"({audit.caption_ratio:.0%}) below {MIN_CAPTION_RATIO:.0%}"
        )
    if audit.median_seconds < MIN_MEDIAN_SECONDS:
        audit.reasons.append(f"median duration {audit.median_seconds / 60:.1f}m below 8.0m")
    if audit.short_ratio > MAX_SHORT_RATIO:
        audit.reasons.append(
            f"shorts/clips {audit.short_count}/{len(audit.videos)} "
            f"({audit.short_ratio:.0%}) above {MAX_SHORT_RATIO:.0%}"
        )

    if not audit.reasons:
        audit.verdict = "PASS_CHANNEL"
    elif len(audit.clean_samples) >= MIN_CLEAN_SAMPLES:
        audit.verdict = "VIDEO_ONLY"
    else:
        audit.verdict = "REJECT"
    return audit


def render_report(audits: list[ChannelAudit], *, units: int) -> str:
    lines = [
        f"Audited {len(audits)} candidate channels with {units} Data API units.",
        "",
    ]
    for audit in audits:
        title = audit.actual_title or "(not found)"
        match = "name ok" if audit.actual_title_matches else f"actual name: {title}"
        lines.append(f"[{audit.verdict}] {audit.candidate.name} ({audit.candidate.id}) — {match}")
        lines.append(
            f"    scope: {audit.candidate.recommended_scope} | "
            f"captions: {audit.caption_true}/{audit.sample_count} "
            f"({audit.caption_ratio:.0%}) | "
            f"median: {audit.median_seconds / 60:.1f}m | "
            f"shorts: {audit.short_count}/{len(audit.videos)} "
            f"({audit.short_ratio:.0%})"
        )
        if audit.clean_samples:
            lines.append(f"    clean samples: {', '.join(audit.clean_samples)}")
        for reason in audit.reasons:
            lines.append(f"    - {reason}")
        lines.append("")
    return "\n".join(lines).rstrip() + "\n"


def _parse_args(argv: list[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, default=DEFAULT_INPUT)
    parser.add_argument("--region", default="VN", help="deployment region code")
    parser.add_argument("--max-units", type=int, default=DEFAULT_MAX_UNITS)
    parser.add_argument("--json", action="store_true", help="print machine-readable JSON")
    parser.add_argument("--limit", type=int, default=0, help="audit only the first N channels")
    return parser.parse_args(argv)


def _key_from_env() -> str:
    for name in ("YOUTUBE_DATA_API_KEY", "YOUTUBE_API_KEY"):
        value = os.environ.get(name)
        if value and value.strip():
            return value.strip()
    raise AuditError(
        "set YOUTUBE_DATA_API_KEY (or YOUTUBE_API_KEY) in the shell first; "
        "the tool never reads .env"
    )


async def run(args: argparse.Namespace, key: str) -> int:
    try:
        candidates = load_candidates(args.input)
    except AuditError as error:
        print(f"cannot read {args.input}: {error}", file=sys.stderr)
        return 1
    if args.limit > 0:
        candidates = candidates[: args.limit]

    budget = Budget(args.max_units)
    audits: list[ChannelAudit] = []
    async with httpx.AsyncClient(timeout=15.0) as client:
        for candidate in candidates:
            try:
                audits.append(
                    await audit_channel(
                        candidate,
                        key=key,
                        client=client,
                        budget=budget,
                        region=args.region,
                    )
                )
            except AuditError as error:
                print(f"{candidate.name}: {error}", file=sys.stderr)
                break

    if args.json:
        print(
            json.dumps(
                [
                    {
                        "id": audit.candidate.id,
                        "name": audit.candidate.name,
                        "topic": audit.candidate.topic,
                        "actual_title": audit.actual_title,
                        "verdict": audit.verdict,
                        "caption_true": audit.caption_true,
                        "sample_count": audit.sample_count,
                        "median_minutes": round(audit.median_seconds / 60, 1),
                        "clean_samples": audit.clean_samples,
                        "reasons": audit.reasons,
                    }
                    for audit in audits
                ],
                ensure_ascii=False,
                indent=2,
            )
        )
    else:
        print(render_report(audits, units=budget.spent))
    return 0


def main(argv: list[str] | None = None) -> int:
    args = _parse_args(argv)
    try:
        key = _key_from_env()
    except AuditError as error:
        print(str(error), file=sys.stderr)
        return 2
    return asyncio.run(run(args, key))


if __name__ == "__main__":
    raise SystemExit(main())
