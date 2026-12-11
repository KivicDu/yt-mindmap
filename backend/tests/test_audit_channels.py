"""Tests for the candidate-channel auditor (ADR 0021). No network."""

from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Any

import pytest

from tools.audit_channels import (
    CHANNELS_URL,
    PLAYLIST_ITEMS_URL,
    VIDEOS_URL,
    AuditError,
    Budget,
    Candidate,
    audit_channel,
    load_candidates,
    parse_iso8601_duration,
)

CHANNEL_ID = "UCYO_jab_esuFRV4b17AJtAw"
UPLOADS = "UUYO_jab_esuFRV4b17AJtAw"


class FakeResponse:
    def __init__(self, payload: dict[str, Any], status_code: int = 200) -> None:
        self._payload = payload
        self.status_code = status_code

    def json(self) -> dict[str, Any]:
        return self._payload


class FakeClient:
    def __init__(self, responses: dict[str, FakeResponse]) -> None:
        self.responses = responses
        self.calls: list[tuple[str, dict[str, str]]] = []

    async def get(self, url: str, params: dict[str, str]) -> FakeResponse:
        self.calls.append((url, params))
        return self.responses[url]


def candidate() -> Candidate:
    return Candidate(CHANNEL_ID, "3Blue1Brown", "mathematics", "channel")


def video_id(index: int) -> str:
    return f"vid{index:08d}"


def channel_page(name: str = "3Blue1Brown", *, made_for_kids: bool = False) -> dict[str, Any]:
    return {
        "items": [
            {
                "id": CHANNEL_ID,
                "snippet": {"title": name},
                "contentDetails": {"relatedPlaylists": {"uploads": UPLOADS}},
                "status": {"madeForKids": made_for_kids},
            }
        ]
    }


def playlist_page(count: int = 20) -> dict[str, Any]:
    return {"items": [{"contentDetails": {"videoId": video_id(index)}} for index in range(count)]}


def video(
    index: int,
    *,
    duration: str = "PT10M",
    caption: bool = True,
    privacy: str = "public",
    embeddable: bool = True,
    live: str = "none",
    upload_status: str = "processed",
    blocked: list[str] | None = None,
) -> dict[str, Any]:
    details: dict[str, Any] = {
        "duration": duration,
        "caption": "true" if caption else "false",
    }
    if blocked is not None:
        details["regionRestriction"] = {"blocked": blocked}
    return {
        "id": video_id(index),
        "snippet": {"liveBroadcastContent": live},
        "contentDetails": details,
        "status": {
            "privacyStatus": privacy,
            "embeddable": embeddable,
            "madeForKids": False,
            "uploadStatus": upload_status,
        },
    }


def videos_page(*videos: dict[str, Any]) -> dict[str, Any]:
    return {"items": list(videos)}


def client_for(*video_pages: dict[str, Any]) -> FakeClient:
    return FakeClient(
        {
            CHANNELS_URL: FakeResponse(channel_page()),
            PLAYLIST_ITEMS_URL: FakeResponse(playlist_page()),
            VIDEOS_URL: FakeResponse(videos_page(*video_pages)),
        }
    )


def audit(client: FakeClient, *, budget: Budget | None = None, region: str = "VN"):
    return asyncio.run(
        audit_channel(
            candidate(),
            key="fake-key",
            client=client,
            budget=budget or Budget(10),
            region=region,
        )
    )


def test_parse_iso8601_duration() -> None:
    assert parse_iso8601_duration("PT1H2M3S") == 3723
    assert parse_iso8601_duration("PT12M30S") == 750
    assert parse_iso8601_duration("PT45S") == 45
    assert parse_iso8601_duration("") == 0
    assert parse_iso8601_duration("nonsense") == 0


def test_all_gates_pass_recommends_the_channel() -> None:
    result = audit(client_for(*(video(index) for index in range(20))))

    assert result.verdict == "PASS_CHANNEL"
    assert result.reasons == []
    assert result.caption_ratio == 1.0
    assert result.median_seconds == 600
    assert len(result.clean_samples) == 5


def test_low_caption_ratio_downgrades_to_videos() -> None:
    videos = [video(index, caption=index < 10) for index in range(20)]
    result = audit(client_for(*videos))

    assert result.verdict == "VIDEO_ONLY"
    assert result.caption_true == 10
    assert result.caption_ratio == 0.5
    assert any("captions" in reason for reason in result.reasons)


def test_short_median_downgrades_when_three_long_lectures_exist() -> None:
    videos = [video(index, duration="PT4M") for index in range(17)]
    videos.extend(video(index, duration="PT20M") for index in range(17, 20))
    result = audit(client_for(*videos))

    assert result.verdict == "VIDEO_ONLY"
    assert result.median_seconds < 480
    assert len(result.clean_samples) == 3
    assert any("median duration" in reason for reason in result.reasons)


def test_channel_with_too_many_shorts_is_downgraded() -> None:
    videos = [video(index, duration="PT20M") for index in range(11)]
    videos.extend(video(index, duration="PT30S") for index in range(11, 20))
    result = audit(client_for(*videos))

    assert result.verdict == "VIDEO_ONLY"
    assert result.short_count == 9
    assert result.short_ratio == 0.45
    assert any("shorts/clips" in reason for reason in result.reasons)


def test_no_clean_samples_rejects() -> None:
    result = audit(client_for(*(video(index, duration="PT3M") for index in range(20))))

    assert result.verdict == "REJECT"
    assert result.clean_samples == []


def test_region_block_counts_as_a_technical_failure() -> None:
    videos = [video(index) for index in range(17)]
    videos.append(video(17, blocked=["VN"], embeddable=False))
    videos.append(video(18, blocked=["VN"]))
    videos.append(video(19))
    result = audit(client_for(*videos))

    assert result.verdict == "VIDEO_ONLY"
    assert any("technical gate" in reason for reason in result.reasons)
    assert "blocked_in_VN" in result.videos[17].issues


def test_missing_channel_is_rejected_without_extra_calls() -> None:
    client = FakeClient({CHANNELS_URL: FakeResponse({"items": []})})

    result = audit(client)

    assert result.verdict == "REJECT"
    assert result.reasons == ["channel id does not exist"]
    assert len(client.calls) == 1


def test_too_few_uploads_is_rejected() -> None:
    client = FakeClient(
        {
            CHANNELS_URL: FakeResponse(channel_page()),
            PLAYLIST_ITEMS_URL: FakeResponse(playlist_page(2)),
        }
    )

    result = audit(client)

    assert result.verdict == "REJECT"
    assert any("only 2 uploads" in reason for reason in result.reasons)
    assert len(client.calls) == 2


def test_network_error_never_echoes_the_request_url() -> None:
    class RaisingClient:
        async def get(self, url: str, params: dict[str, str]) -> FakeResponse:
            raise RuntimeError(f"{url}?key=SECRET")

    with pytest.raises(AuditError, match="request failed") as caught:
        audit(RaisingClient())  # type: ignore[arg-type]

    assert "SECRET" not in str(caught.value)


def test_budget_stops_before_an_extra_call() -> None:
    budget = Budget(1)
    with pytest.raises(AuditError, match="quota budget"):
        audit(client_for(video(0)), budget=budget)
    assert budget.spent == 1


def test_load_candidates_validates_schema(tmp_path: Path) -> None:
    path = tmp_path / "candidates.yaml"
    path.write_text(
        "\n".join(
            [
                "version: 1",
                "channels:",
                f"  - id: {CHANNEL_ID}",
                '    name: "3Blue1Brown"',
                '    topic: "mathematics"',
                '    status: "candidate"',
                '    recommended_scope: "channel"',
            ]
        ),
        encoding="utf-8",
    )

    candidates = load_candidates(path)

    assert candidates == [candidate()]


def test_load_candidates_refuses_unknown_keys(tmp_path: Path) -> None:
    path = tmp_path / "candidates.yaml"
    path.write_text(
        "\n".join(
            [
                "version: 1",
                "channels:",
                f"  - id: {CHANNEL_ID}",
                '    name: "3Blue1Brown"',
                '    topic: "mathematics"',
                '    status: "candidate"',
                '    recommended_scope: "channel"',
                "    approved: 2026-12-09",
            ]
        ),
        encoding="utf-8",
    )

    with pytest.raises(AuditError, match="unknown keys"):
        load_candidates(path)


def test_load_candidates_refuses_a_bad_id(tmp_path: Path) -> None:
    path = tmp_path / "candidates.yaml"
    path.write_text(
        "\n".join(
            [
                "version: 1",
                "channels:",
                "  - id: UCnot-a-real-id",
                '    name: "Nope"',
                '    topic: "mathematics"',
                '    status: "candidate"',
                '    recommended_scope: "channel"',
            ]
        ),
        encoding="utf-8",
    )

    with pytest.raises(AuditError, match="UC… channel id"):
        load_candidates(path)
