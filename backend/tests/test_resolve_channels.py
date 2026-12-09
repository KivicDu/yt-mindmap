"""Tests for the owner-driven channel importer (ADR 0021). No network."""

from __future__ import annotations

import asyncio
import datetime as dt
from pathlib import Path
from typing import Any

import pytest

from tools.resolve_channels import (
    Budget,
    Channel,
    ResolveError,
    Source,
    parse_source,
    read_sources,
    render_yaml,
    resolve_channel,
)


class FakeResponse:
    def __init__(self, data: dict[str, Any], status_code: int = 200) -> None:
        self._data = data
        self.status_code = status_code

    def json(self) -> dict[str, Any]:
        return self._data


class FakeClient:
    def __init__(self, responses: list[FakeResponse]) -> None:
        self.responses = responses
        self.calls: list[tuple[str, dict[str, str]]] = []

    async def get(self, url: str, params: dict[str, str]) -> FakeResponse:
        self.calls.append((url, params))
        return self.responses.pop(0)


def channel_page(channel_id: str, name: str) -> dict[str, Any]:
    return {"items": [{"id": channel_id, "snippet": {"title": name}}]}


def video_page(channel_id: str, name: str) -> dict[str, Any]:
    return {"items": [{"snippet": {"channelId": channel_id, "channelTitle": name}}]}


def test_parse_source_reads_every_supported_shape() -> None:
    channel_id = "UCYO_jab_esuFRV4b17AJtAw"
    video_id = "WUvTyaaNkzM"

    assert parse_source(channel_id) == Source("id", channel_id, channel_id)
    assert parse_source(f"https://www.youtube.com/channel/{channel_id}") == Source(
        "id", channel_id, f"https://www.youtube.com/channel/{channel_id}"
    )
    assert parse_source("https://www.youtube.com/@3blue1brown/videos") == Source(
        "handle", "@3blue1brown", "https://www.youtube.com/@3blue1brown/videos"
    )
    assert parse_source("@3blue1brown") == Source("handle", "@3blue1brown", "@3blue1brown")
    assert parse_source("https://youtube.com/user/legacy") == Source(
        "username", "legacy", "https://youtube.com/user/legacy"
    )
    assert parse_source(f"https://youtu.be/{video_id}") == Source(
        "video", video_id, f"https://youtu.be/{video_id}"
    )
    assert parse_source(f"https://www.youtube.com/watch?v={video_id}&t=30") == Source(
        "video", video_id, f"https://www.youtube.com/watch?v={video_id}&t=30"
    )
    assert parse_source(f"https://www.youtube.com/shorts/{video_id}") == Source(
        "video", video_id, f"https://www.youtube.com/shorts/{video_id}"
    )


def test_parse_source_refuses_what_it_cannot_resolve() -> None:
    for raw in (
        "",
        "https://example.com/@channel",
        "https://www.youtube.com/c/old-name",
        "https://www.youtube.com/playlist?list=PL123",
        "https://www.youtube.com/watch?v=too-short",
    ):
        with pytest.raises(ResolveError):
            parse_source(raw)


def test_read_sources_skips_comments_and_duplicates(tmp_path: Path) -> None:
    path = tmp_path / "channels.todo.txt"
    path.write_text(
        """
        # owner list
        https://www.youtube.com/@one   # first
        https://www.youtube.com/@one/videos
        UCYO_jab_esuFRV4b17AJtAw
        """,
        encoding="utf-8",
    )
    sources = read_sources(path)
    assert [(source.kind, source.value) for source in sources] == [
        ("handle", "@one"),
        ("id", "UCYO_jab_esuFRV4b17AJtAw"),
    ]


def test_render_yaml_matches_the_schema_and_is_stable() -> None:
    yaml = render_yaml(
        [
            Channel("UCYO_jab_esuFRV4b17AJtAw", 'Three "Blue" One Brown', "@3blue1brown"),
            Channel("UCtoanhoc000000000000001", "Toán học Việt", "UCtoanhoc000000000000001"),
        ],
        topic="mathematics",
        note="Essence series",
        approved=dt.date(2026, 12, 9),
    )
    lines = yaml.splitlines()
    assert lines[0] == "version: 1"
    assert lines[1] == "channels:"
    assert '    name: "Three \\"Blue\\" One Brown"' in lines
    assert "    approved: 2026-12-09" in lines
    assert lines[-2:] == ["videos: []", "subtitle_sha256: []"]
    assert lines[2] == "  - id: UCYO_jab_esuFRV4b17AJtAw"
    assert "Toán học Việt" in yaml


def test_render_yaml_handles_an_empty_list() -> None:
    yaml = render_yaml([], topic="x", note="y", approved=dt.date(2026, 12, 9))
    assert yaml == "version: 1\nchannels: []\nvideos: []\nsubtitle_sha256: []\n"


def test_resolve_channel_by_handle_spends_one_unit() -> None:
    key = "fake-key-that-must-never-appear"
    client = FakeClient([FakeResponse(channel_page("UCYO_jab_esuFRV4b17AJtAw", "3Blue1Brown"))])
    budget = Budget(10)

    channel = asyncio.run(
        resolve_channel(
            Source("handle", "@3blue1brown", "@3blue1brown"),
            key=key,
            client=client,
            budget=budget,
        )
    )

    assert channel.id == "UCYO_jab_esuFRV4b17AJtAw"
    assert channel.name == "3Blue1Brown"
    assert budget.spent == 1
    url, params = client.calls[0]
    assert params["forHandle"] == "@3blue1brown"
    assert params["key"] == key
    assert "channels" in url


def test_resolve_channel_from_a_video_url() -> None:
    video_id = "WUvTyaaNkzM"
    client = FakeClient([FakeResponse(video_page("UCYO_jab_esuFRV4b17AJtAw", "3Blue1Brown"))])
    budget = Budget(10)

    channel = asyncio.run(
        resolve_channel(Source("video", video_id, video_id), key="k", client=client, budget=budget)
    )

    assert channel.id == "UCYO_jab_esuFRV4b17AJtAw"
    assert client.calls[0][1]["id"] == video_id
    assert "videos" in client.calls[0][0]


def test_resolve_channel_reports_a_miss_without_copy() -> None:
    client = FakeClient([FakeResponse({"items": []})])
    with pytest.raises(ResolveError, match="no channel"):
        asyncio.run(
            resolve_channel(
                Source("id", "UCYO_jab_esuFRV4b17AJtAw", "UCYO_jab_esuFRV4b17AJtAw"),
                key="k",
                client=client,
                budget=Budget(10),
            )
        )


def test_budget_refuses_before_the_call() -> None:
    client = FakeClient([])
    with pytest.raises(ResolveError, match="budget"):
        asyncio.run(
            resolve_channel(
                Source("id", "UCYO_jab_esuFRV4b17AJtAw", "UCYO_jab_esuFRV4b17AJtAw"),
                key="k",
                client=client,
                budget=Budget(0),
            )
        )
    assert client.calls == []
