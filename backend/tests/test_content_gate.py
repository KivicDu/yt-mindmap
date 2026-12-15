"""ADR 0019: the gate at every entry point and on reopen."""

import pytest
from fastapi.testclient import TestClient
from test_content_policy import fake_captions, fake_oembed
from test_sharing import create_project, register

import main as main_module
from app.core.config import get_settings
from app.models.project import Project
from app.services import subtitle_guard
from subtitles import parse_vtt_or_srt

SAFE_SRT = """1
00:00:01,000 --> 00:00:03,000
Hôm nay chúng ta học về cơ sở dữ liệu.

2
00:00:03,000 --> 00:00:05,000
Câu lệnh SELECT lấy dữ liệu từ bảng.
"""

HARMFUL_SRT = """1
00:00:01,000 --> 00:00:03,000
Cách hack vào hệ thống tài khoản ngân hàng.

2
00:00:03,000 --> 00:00:05,000
Đầu tiên hãy tải công cụ về máy.
"""


@pytest.fixture()
def enforced(monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "CONTENT_POLICY", "enforce")
    monkeypatch.setattr(settings, "CONTENT_REQUIRE_ALLOWLIST", True)
    monkeypatch.setattr(settings, "CONTENT_SUBTITLE_SCAN_ENABLED", True)
    monkeypatch.setattr(settings, "CONTENT_CLASSIFIER_ENABLED", False)
    for name in (
        "CONTENT_ALLOW_CHANNELS",
        "CONTENT_ALLOW_CHANNEL_IDS",
        "CONTENT_ALLOW_VIDEO_IDS",
        "CONTENT_ALLOW_SUBTITLE_SHA256",
        "CONTENT_BLOCK_CHANNELS",
        "CONTENT_BLOCK_CHANNEL_IDS",
        "CONTENT_BLOCK_VIDEO_IDS",
        "CONTENT_BLOCK_SUBTITLE_SHA256",
    ):
        monkeypatch.setattr(settings, name, "")
    yield settings


def _digest(srt: str) -> str:
    return subtitle_guard.digest_cues(parse_vtt_or_srt(srt))


def test_upload_with_a_harm_instruction_is_refused(client: TestClient, enforced):
    response = client.post("/transcript", json={"file_content": HARMFUL_SRT})

    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "subtitle_sensitive"
    assert main_module.sessions == {}


def test_upload_is_private_text_without_a_player(client: TestClient, enforced):
    response = client.post(
        "/transcript",
        json={
            "url": "https://www.youtube.com/watch?v=abcdefghijk",
            "file_content": SAFE_SRT,
        },
    )

    assert response.status_code == 200
    body = response.json()
    assert body["video_id"] is None
    assert body["content_label"] == "text_source"
    assert body["content_verified"] is False
    assert body["transcript_source"] == "upload"


def test_hash_allowlisted_upload_is_verified(client: TestClient, enforced, monkeypatch):
    monkeypatch.setattr(enforced, "CONTENT_ALLOW_SUBTITLE_SHA256", _digest(SAFE_SRT))

    response = client.post("/transcript", json={"file_content": SAFE_SRT})

    assert response.status_code == 200
    assert response.json()["content_verified"] is True


def test_blocklisted_subtitle_hash_is_refused(client: TestClient, enforced, monkeypatch):
    monkeypatch.setattr(enforced, "CONTENT_BLOCK_SUBTITLE_SHA256", _digest(SAFE_SRT))

    response = client.post("/transcript", json={"file_content": SAFE_SRT})

    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "video_blocked"


def test_reopen_demotes_an_upload_whose_hash_is_no_longer_approved(
    client: TestClient, db_session, enforced, monkeypatch
):
    monkeypatch.setattr(enforced, "CONTENT_ALLOW_SUBTITLE_SHA256", _digest(SAFE_SRT))
    headers = register(client)
    session_id = client.post("/transcript", json={"file_content": SAFE_SRT}).json()[
        "session_id"
    ]
    project = client.post(
        "/api/projects/autosave", json={"session_id": session_id}, headers=headers
    ).json()

    monkeypatch.setattr(enforced, "CONTENT_ALLOW_SUBTITLE_SHA256", "")
    reopened = client.post(
        "/transcript", json={"project_id": project["id"]}, headers=headers
    )

    assert reopened.status_code == 200
    assert reopened.json()["content_verified"] is False
    assert db_session.get(Project, project["id"]).subtitle_sha256 == _digest(SAFE_SRT)


def test_paste_matches_an_allowlisted_channel_id(
    client: TestClient, enforced, monkeypatch
):
    monkeypatch.setattr(enforced, "CONTENT_ALLOW_CHANNEL_IDS", "UCTEACHER000000000000000")
    fake_oembed(monkeypatch, channel="Teacher")
    fake_captions(monkeypatch)
    async def fake_channel_id(_video_id: str) -> str:
        return "UCTEACHER000000000000000"

    monkeypatch.setattr(
        main_module.youtube_search, "fetch_channel_id", fake_channel_id
    )

    response = client.post(
        "/transcript", json={"url": "https://youtu.be/abcdefghijk"}
    )

    assert response.status_code == 200
    assert response.json()["content_verified"] is True
    assert next(iter(main_module.sessions.values()))["video_channel_id"] == (
        "UCTEACHER000000000000000"
    )


def test_reopen_refuses_a_source_removed_from_the_allowlist(
    client: TestClient, db_session, enforced, monkeypatch
):
    headers = register(client)
    project = create_project(client, headers)
    row = db_session.get(Project, project["id"])
    row.video_author = "Teacher"
    row.video_channel_id = "UCTEACHER000000000000000"
    row.content_verified = True
    db_session.commit()
    monkeypatch.setattr(enforced, "CONTENT_ALLOW_CHANNEL_IDS", "UCTEACHER000000000000000")

    approved = client.post(
        "/transcript", json={"project_id": project["id"]}, headers=headers
    )
    assert approved.status_code == 200
    assert approved.json()["content_verified"] is True

    monkeypatch.setattr(enforced, "CONTENT_ALLOW_CHANNEL_IDS", "")
    refused = client.post(
        "/transcript", json={"project_id": project["id"]}, headers=headers
    )

    assert refused.status_code == 422
    assert refused.json()["detail"]["code"] == "allowlist_not_configured"


def test_removal_demotes_a_project_instead_of_deleting_it(
    client: TestClient, db_session, enforced, monkeypatch
):
    headers = register(client)
    project = create_project(client, headers)
    row = db_session.get(Project, project["id"])
    row.video_author = "Teacher"
    row.video_channel_id = "UCTEACHER000000000000000"
    row.content_verified = True
    db_session.commit()
    monkeypatch.setattr(enforced, "CONTENT_ALLOW_CHANNEL_IDS", "UCTEACHER000000000000000")
    monkeypatch.setattr(enforced, "CONTENT_STUDY_REQUIRE_ALLOWLIST", None)
    monkeypatch.setattr(enforced, "CONTENT_REQUIRE_ALLOWLIST", False)

    approved = client.post(
        "/transcript", json={"project_id": project["id"]}, headers=headers
    )
    assert approved.status_code == 200
    assert approved.json()["content_verified"] is True

    monkeypatch.setattr(enforced, "CONTENT_ALLOW_CHANNEL_IDS", "")
    demoted = client.post(
        "/transcript", json={"project_id": project["id"]}, headers=headers
    )

    # ADR 0021: the map still opens for study, but the public link is gone.
    assert demoted.status_code == 200
    assert demoted.json()["content_verified"] is False
    assert demoted.json()["content_label"] == "unverified"


def test_unapproved_paste_studies_unverified_when_open(
    client: TestClient, enforced, monkeypatch
):
    monkeypatch.setattr(enforced, "CONTENT_STUDY_REQUIRE_ALLOWLIST", None)
    monkeypatch.setattr(enforced, "CONTENT_REQUIRE_ALLOWLIST", False)
    monkeypatch.setattr(enforced, "CONTENT_ALLOW_CHANNELS", "Someone Else")
    fake_oembed(monkeypatch, channel="Teacher")
    fake_captions(monkeypatch)

    response = client.post(
        "/transcript", json={"url": "https://youtu.be/abcdefghijk"}
    )

    assert response.status_code == 200
    body = response.json()
    assert body["content_label"] == "unverified"
    assert body["content_verified"] is False


def test_legacy_verified_rows_are_not_destroyed(
    client: TestClient, db_session, enforced
):
    headers = register(client)
    project = create_project(client, headers)
    row = db_session.get(Project, project["id"])
    row.content_verified = True
    row.video_author = None
    row.video_channel_id = None
    row.subtitle_sha256 = None
    db_session.commit()

    response = client.post(
        "/transcript", json={"project_id": project["id"]}, headers=headers
    )

    # No provenance exists to re-check, so the old verdict is kept. New rows
    # always store provenance and never take this branch.
    assert response.status_code == 200
    assert response.json()["content_verified"] is True
