"""Turn a list of YouTube channels into ``content/approved_channels.yaml``.

The owner pastes channel URLs, handles or ids into a text file; this tool asks
the Data API for the stable ``UC…`` id and display name, then renders the file
ADR 0021 describes. Approval is the deliberate run with ``--write`` — the tool
never runs on its own and the weekly suggestion job never calls it.

Input (``content/channels.todo.txt`` by default), one source per line:

    https://www.youtube.com/@3blue1brown
    https://www.youtube.com/channel/UCYO_jab_esuFRV4b17AJtAw
    https://www.youtube.com/user/legacy-name
    https://www.youtube.com/watch?v=WUvTyaaNkzM   # resolves that video's channel
    @handle
    UCYO_jab_esuFRV4b17AJtAw

A video URL approves nothing: it only identifies the channel it belongs to.
Use ``videos:`` in the YAML for a single lecture on a mixed channel.

The key is read from ``YOUTUBE_DATA_API_KEY`` in the process environment. This
tool never opens ``.env`` and never prints the key. Without ``--write`` it only
prints the YAML, so a dry run costs quota but changes nothing.
"""

from __future__ import annotations

import argparse
import asyncio
import datetime as dt
import json
import os
import re
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

import httpx

CHANNELS_URL = "https://www.googleapis.com/youtube/v3/channels"
VIDEOS_URL = "https://www.googleapis.com/youtube/v3/videos"
CHANNEL_ID = re.compile(r"^UC[\w-]{22}$")
VIDEO_ID = re.compile(r"^[\w-]{11}$")
DEFAULT_INPUT = Path("content/channels.todo.txt")
DEFAULT_OUTPUT = Path("content/approved_channels.yaml")
DEFAULT_MAX_UNITS = 100


class ResolveError(RuntimeError):
    """A line could not be resolved; the message is safe to print."""


@dataclass(frozen=True)
class Source:
    kind: str  # "id" | "handle" | "username" | "video"
    value: str
    raw: str


@dataclass(frozen=True)
class Channel:
    id: str
    name: str
    source: str


def parse_source(raw: str) -> Source:
    """Classify one input line without touching the network."""
    text = raw.strip()
    if not text:
        raise ResolveError("empty line")
    if CHANNEL_ID.match(text):
        return Source("id", text, raw)
    if VIDEO_ID.match(text):
        return Source("video", text, raw)
    if text.startswith("@"):
        return Source("handle", text, raw)

    parsed = urlparse(text if "://" in text else f"https://{text}")
    host = parsed.netloc.lower().removeprefix("www.").removeprefix("m.")
    if host not in {"youtube.com", "youtu.be"}:
        raise ResolveError("not a YouTube URL")
    parts = [part for part in parsed.path.split("/") if part]

    if host == "youtu.be" and parts:
        if VIDEO_ID.match(parts[0]):
            return Source("video", parts[0], raw)
        raise ResolveError("not a video id")

    if not parts:
        raise ResolveError("no channel or video in the URL")
    head = parts[0]
    if head == "watch":
        video_id = parse_qs(parsed.query).get("v", [""])[0]
        if VIDEO_ID.match(video_id):
            return Source("video", video_id, raw)
        raise ResolveError("watch URL without a valid v=")
    if head in {"shorts", "embed", "live", "v"} and len(parts) > 1:
        if VIDEO_ID.match(parts[1]):
            return Source("video", parts[1], raw)
        raise ResolveError("not a video id")
    if head == "channel" and len(parts) > 1:
        if CHANNEL_ID.match(parts[1]):
            return Source("id", parts[1], raw)
        raise ResolveError("channel URL without a valid UC id")
    if head == "user" and len(parts) > 1:
        return Source("username", parts[1], raw)
    if head == "c":
        raise ResolveError("legacy /c/ names need a UC id or @handle")
    if head.startswith("@") and len(head) > 1:
        return Source("handle", head, raw)
    raise ResolveError("unsupported YouTube URL")


def read_sources(path: Path) -> list[Source]:
    sources: list[Source] = []
    seen: set[tuple[str, str]] = set()
    for line in path.read_text(encoding="utf-8").splitlines():
        text = line.split("#", 1)[0].strip()
        if not text:
            continue
        source = parse_source(text)
        key = (source.kind, source.value)
        if key in seen:
            continue
        seen.add(key)
        sources.append(source)
    return sources


class Budget:
    """One unit per ``channels.list`` / ``videos.list`` call."""

    def __init__(self, max_units: int) -> None:
        self.max_units = max_units
        self.spent = 0

    def spend(self, units: int = 1) -> None:
        if self.spent + units > self.max_units:
            raise ResolveError(f"quota budget of {self.max_units} units would be exceeded")
        self.spent += units


async def _get(client: Any, url: str, params: dict[str, str]) -> dict[str, Any]:
    try:
        response = await client.get(url, params=params)
    except Exception as error:  # noqa: BLE001 - never echo a URL that holds the key
        raise ResolveError(
            f"Data API request failed ({type(error).__name__})"
        ) from None
    if getattr(response, "status_code", 200) != 200:
        raise ResolveError(f"Data API answered {response.status_code}")
    return response.json()


async def resolve_channel(
    source: Source,
    *,
    key: str,
    client: Any,
    budget: Budget,
) -> Channel:
    """Resolve one source to its stable channel id and display name."""
    budget.spend()
    if source.kind == "id":
        data = await _get(client, CHANNELS_URL, {"part": "snippet", "id": source.value, "key": key})
    elif source.kind == "handle":
        data = await _get(
            client, CHANNELS_URL, {"part": "snippet", "forHandle": source.value, "key": key}
        )
    elif source.kind == "username":
        data = await _get(
            client, CHANNELS_URL, {"part": "snippet", "forUsername": source.value, "key": key}
        )
    else:
        data = await _get(client, VIDEOS_URL, {"part": "snippet", "id": source.value, "key": key})

    items = data.get("items") or []
    if not items:
        raise ResolveError("no channel found for that source")
    item = items[0]
    if source.kind == "video":
        snippet = item.get("snippet") or {}
        channel_id = snippet.get("channelId")
        name = snippet.get("channelTitle")
    else:
        channel_id = item.get("id")
        name = (item.get("snippet") or {}).get("title")
    if not isinstance(channel_id, str) or not CHANNEL_ID.match(channel_id):
        raise ResolveError("Data API returned no usable channel id")
    label = name if isinstance(name, str) and name.strip() else channel_id
    return Channel(channel_id, label.strip(), source.raw)


def render_yaml(
    channels: list[Channel],
    *,
    topic: str,
    note: str,
    approved: dt.date,
) -> str:
    """Render the ADR 0021 schema; JSON strings are valid YAML scalars."""
    if not channels:
        return "version: 1\nchannels: []\nvideos: []\nsubtitle_sha256: []\n"
    lines = ["version: 1", "channels:"]
    for channel in sorted(channels, key=lambda item: item.name.casefold()):
        lines.extend(
            [
                f"  - id: {channel.id}",
                f"    name: {json.dumps(channel.name, ensure_ascii=False)}",
                f"    topic: {json.dumps(topic, ensure_ascii=False)}",
                f"    approved: {approved.isoformat()}",
                f"    note: {json.dumps(note, ensure_ascii=False)}",
            ]
        )
    lines.extend(["videos: []", "subtitle_sha256: []"])
    return "\n".join(lines) + "\n"


def _parse_args(argv: list[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, default=DEFAULT_INPUT)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--topic", required=True, help="topic stored on every new channel")
    parser.add_argument("--note", default="Bulk import", help="note stored on every new channel")
    parser.add_argument("--date", type=dt.date.fromisoformat, default=None)
    parser.add_argument("--max-units", type=int, default=DEFAULT_MAX_UNITS)
    parser.add_argument("--write", action="store_true", help="write the file instead of printing")
    return parser.parse_args(argv)


async def run(args: argparse.Namespace, key: str) -> int:
    if not args.input.exists():
        print(f"missing input list: {args.input}", file=sys.stderr)
        return 1
    if args.write and args.out.exists():
        print(
            f"{args.out} already exists; add new entries by hand so edits are not lost",
            file=sys.stderr,
        )
        return 1

    try:
        sources = read_sources(args.input)
    except ResolveError as error:
        print(f"cannot read {args.input}: {error}", file=sys.stderr)
        return 1

    budget = Budget(args.max_units)
    channels: list[Channel] = []
    failures: list[tuple[str, str]] = []
    async with httpx.AsyncClient(timeout=10.0) as client:
        for source in sources:
            try:
                channels.append(
                    await resolve_channel(source, key=key, client=client, budget=budget)
                )
            except ResolveError as error:
                failures.append((source.raw, str(error)))

    yaml = render_yaml(
        channels,
        topic=args.topic,
        note=args.note,
        approved=args.date or dt.date.today(),
    )
    if args.write and channels:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(yaml, encoding="utf-8")
        print(f"wrote {len(channels)} channels to {args.out} ({budget.spent} API units)")
    else:
        print(yaml, end="")
        print(f"# {len(channels)} channels, {budget.spent} API units", file=sys.stderr)

    for raw, reason in failures:
        print(f"skipped {raw!r}: {reason}", file=sys.stderr)
    if args.write and not channels:
        return 1
    return 0 if not failures else 1


def main(argv: list[str] | None = None) -> int:
    args = _parse_args(argv)
    key = os.environ.get("YOUTUBE_DATA_API_KEY", "").strip()
    if not key:
        print("set YOUTUBE_DATA_API_KEY in the environment first", file=sys.stderr)
        return 1
    return asyncio.run(run(args, key))


if __name__ == "__main__":
    raise SystemExit(main())
