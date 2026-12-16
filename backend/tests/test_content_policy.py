"""ADR 0019: the allowlist is the gate, not a hint."""

import pytest
from fastapi.testclient import TestClient

import main as main_module
from app.core.config import Settings, get_settings
from app.services.content_policy import VideoMetadata, evaluate


def settings(**overrides) -> Settings:
    defaults = {
        "CONTENT_POLICY": "enforce",
        "CONTENT_REQUIRE_ALLOWLIST": True,
        "CONTENT_ALLOW_CHANNELS": "",
        "CONTENT_ALLOW_CHANNEL_IDS": "",
        "CONTENT_ALLOW_VIDEO_IDS": "",
        "CONTENT_ALLOW_SUBTITLE_SHA256": "",
        "CONTENT_BLOCK_CHANNELS": "",
        "CONTENT_BLOCK_CHANNEL_IDS": "",
        "CONTENT_BLOCK_VIDEO_IDS": "",
        "CONTENT_BLOCK_SUBTITLE_SHA256": "",
    }
    defaults.update(overrides)
    return Settings(**defaults)


def lecture_meta(**overrides) -> VideoMetadata:
    defaults = {
        "video_id": "abcdefghijk",
        "title": "Introduction to biology",
        "author_name": "Teacher",
        "channel_id": "UCteacher0000000000000000",
        "oembed_checked": True,
        "cue_count": 120,
        "duration_seconds": 600.0,
    }
    defaults.update(overrides)
    return VideoMetadata(**defaults)


@pytest.fixture()
def enforced(monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "CONTENT_POLICY", "enforce")
    monkeypatch.setattr(settings, "CONTENT_REQUIRE_ALLOWLIST", True)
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
    yield


class _Response:
    def __init__(self, status_code, payload):
        self.status_code = status_code
        self._payload = payload

    def json(self):
        return self._payload


class _OembedClient:
    status_code = 200
    payload = {}
    offline = False

    def __init__(self, *args, **kwargs):
        pass

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False

    async def get(self, _url, params=None):
        if self.offline:
            raise OSError("offline")
        return _Response(self.status_code, self.payload)


def fake_oembed(monkeypatch, *, title="A lecture", channel="Teacher", offline=False):
    class Client(_OembedClient):
        payload = {
            "title": title,
            "author_name": channel,
            "thumbnail_url": "https://img.example/thumb.jpg",
        }
        offline_flag = offline

        async def get(self, url, params=None):
            if self.offline_flag:
                raise OSError("offline")
            return await super().get(url, params)

    monkeypatch.setattr(main_module.httpx, "AsyncClient", Client)


def fake_captions(monkeypatch, cues=120):
    def fetch(_url, _lang=None):
        entries = [
            {"start": index * 2.0, "duration": 2.0, "text": f"cue {index}"}
            for index in range(cues)
        ]
        return entries, "en"

    monkeypatch.setattr(main_module, "fetch_transcript", fetch)


def test_policy_off_keeps_the_old_behaviour():
    decision = evaluate(
        lecture_meta(title="Official music video"), settings(CONTENT_POLICY="off")
    )
    assert decision.allowed is True
    assert decision.label == "unverified"
    assert decision.verified is False


def test_study_is_open_by_default_without_an_allowlist():
    decision = evaluate(
        lecture_meta(),
        settings(CONTENT_STUDY_REQUIRE_ALLOWLIST=None, CONTENT_REQUIRE_ALLOWLIST=None),
    )
    assert decision.allowed is True
    assert decision.label == "unverified"
    assert decision.verified is False
    assert decision.reason == "allowlist_not_required"


def test_closed_mode_refuses_without_an_allowlist():
    decision = evaluate(lecture_meta(), settings(CONTENT_STUDY_REQUIRE_ALLOWLIST=True))
    assert decision.allowed is False
    assert decision.code == "allowlist_not_configured"
    assert decision.verified is False


def test_the_new_flag_wins_over_the_deprecated_alias():
    assert (
        settings(
            CONTENT_REQUIRE_ALLOWLIST=True,
            CONTENT_STUDY_REQUIRE_ALLOWLIST=False,
        ).study_requires_allowlist
        is False
    )
    assert (
        settings(
            CONTENT_REQUIRE_ALLOWLIST=True,
            CONTENT_STUDY_REQUIRE_ALLOWLIST=None,
        ).study_requires_allowlist
        is True
    )


def test_owner_can_explicitly_opt_out_of_the_allowlist():
    decision = evaluate(lecture_meta(), settings(CONTENT_REQUIRE_ALLOWLIST=False))
    assert decision.allowed is True
    # Usable, but never claimed as an approved lecture.
    assert decision.label == "unverified"
    assert decision.verified is False


def test_blocklist_refuses_every_identifier():
    by_id = evaluate(
        lecture_meta(video_id="BADVIDEOID1"),
        settings(CONTENT_BLOCK_VIDEO_IDS="badvideoid1"),
    )
    by_channel = evaluate(
        lecture_meta(author_name="Sensitive Channel"),
        settings(CONTENT_BLOCK_CHANNELS="nhay cam, sensitive channel"),
    )
    by_channel_id = evaluate(
        lecture_meta(channel_id="UCbad0000000000000000000"),
        settings(CONTENT_BLOCK_CHANNEL_IDS="ucbad0000000000000000000"),
    )
    by_hash = evaluate(
        lecture_meta(subtitle_hash="a" * 64, source="upload"),
        settings(CONTENT_BLOCK_SUBTITLE_SHA256="a" * 64),
    )
    for decision in (by_id, by_channel, by_channel_id, by_hash):
        assert decision.allowed is False
        assert decision.code == "video_blocked"


def test_allowlist_verifies_matches_and_leaves_the_rest_studyable():
    miss = evaluate(
        lecture_meta(author_name="Random", channel_id="UCrandom000000000000000"),
        settings(
            CONTENT_ALLOW_CHANNELS="Teacher",
            CONTENT_STUDY_REQUIRE_ALLOWLIST=False,
        ),
    )
    by_video = evaluate(
        lecture_meta(), settings(CONTENT_ALLOW_VIDEO_IDS="abcdefghijk")
    )
    by_channel_id = evaluate(
        lecture_meta(),
        settings(CONTENT_ALLOW_CHANNEL_IDS="ucteacher0000000000000000"),
    )
    by_channel_name = evaluate(
        lecture_meta(author_name="Giáo viên"),
        settings(CONTENT_ALLOW_CHANNELS="giao vien"),
    )
    # ADR 0021: outside the list is still studyable, just not shareable.
    assert miss.allowed is True
    assert miss.label == "unverified"
    assert miss.verified is False
    assert miss.reason == "study_open"
    for decision in (by_video, by_channel_id, by_channel_name):
        assert decision.allowed is True
        assert decision.label == "lecture"
        assert decision.verified is True


def test_closed_mode_still_refuses_metadata_outside_the_allowlist():
    decision = evaluate(
        lecture_meta(oembed_checked=False, author_name=None, channel_id=None),
        settings(
            CONTENT_ALLOW_CHANNELS="Teacher",
            CONTENT_STUDY_REQUIRE_ALLOWLIST=True,
        ),
    )
    assert decision.allowed is False
    assert decision.reason == "allowlist_metadata_unavailable"
    assert decision.verified is False


def test_closed_mode_refuses_an_unapproved_source():
    decision = evaluate(
        lecture_meta(author_name="Random"),
        settings(
            CONTENT_ALLOW_CHANNELS="Teacher",
            CONTENT_STUDY_REQUIRE_ALLOWLIST=True,
        ),
    )
    assert decision.allowed is False
    assert decision.code == "content_not_lecture"


def test_a_video_id_allowlist_entry_works_without_oembed():
    decision = evaluate(
        lecture_meta(oembed_checked=False, author_name=None, channel_id=None),
        settings(CONTENT_ALLOW_VIDEO_IDS="abcdefghijk"),
    )
    assert decision.allowed is True
    assert decision.verified is True


def test_upload_is_private_text_until_its_digest_is_approved():
    unverified = evaluate(
        lecture_meta(video_id="", subtitle_hash="b" * 64, source="upload"),
        settings(CONTENT_ALLOW_VIDEO_IDS="abcdefghijk"),
    )
    verified = evaluate(
        lecture_meta(video_id="", subtitle_hash="b" * 64, source="upload"),
        settings(CONTENT_ALLOW_SUBTITLE_SHA256="b" * 64),
    )
    assert unverified.allowed is True
    assert unverified.label == "text_source"
    assert unverified.verified is False
    assert verified.allowed is True
    assert verified.verified is True


def test_blocked_video_never_reaches_the_transcript_client(enforced, monkeypatch):
    def must_not_run(*args, **kwargs):
        raise AssertionError("captions must not be fetched for a blocked video")

    monkeypatch.setattr(main_module, "fetch_transcript", must_not_run)
    monkeypatch.setattr(get_settings(), "CONTENT_BLOCK_VIDEO_IDS", "abcdefghijk")
    fake_oembed(monkeypatch)

    response = TestClient(main_module.app).post(
        "/transcript", json={"url": "https://youtu.be/abcdefghijk"}
    )

    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "video_blocked"
    assert main_module.sessions == {}


def test_allowlist_miss_is_refused_before_any_fetch(enforced, monkeypatch):
    def must_not_run(*args, **kwargs):
        raise AssertionError("captions must not be fetched outside the allowlist")

    monkeypatch.setattr(main_module, "fetch_transcript", must_not_run)
    monkeypatch.setattr(get_settings(), "CONTENT_ALLOW_CHANNELS", "Teacher")
    fake_oembed(monkeypatch, channel="Unknown channel")

    response = TestClient(main_module.app).post(
        "/transcript", json={"url": "https://youtu.be/abcdefghijk"}
    )

    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "content_not_lecture"


def test_empty_allowlist_refuses_before_any_fetch(enforced, monkeypatch):
    def must_not_run(*args, **kwargs):
        raise AssertionError("an unconfigured gate must not fetch captions")

    monkeypatch.setattr(main_module, "fetch_transcript", must_not_run)
    fake_oembed(monkeypatch)

    response = TestClient(main_module.app).post(
        "/transcript", json={"url": "https://youtu.be/abcdefghijk"}
    )

    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "allowlist_not_configured"


def test_allowed_lecture_creates_a_verified_session(enforced, monkeypatch):
    client = TestClient(main_module.app)
    monkeypatch.setattr(get_settings(), "CONTENT_ALLOW_CHANNELS", "Teacher")
    fake_oembed(monkeypatch, channel="Teacher")
    fake_captions(monkeypatch)

    response = client.post("/transcript", json={"url": "https://youtu.be/abcdefghijk"})

    assert response.status_code == 200
    body = response.json()
    assert body["content_label"] == "lecture"
    assert body["content_verified"] is True
    session = next(iter(main_module.sessions.values()))
    assert session["content_label"] == "lecture"
    assert session["video_author"] == "Teacher"


def test_oembed_outage_still_works_for_an_allowed_video_id(enforced, monkeypatch):
    monkeypatch.setattr(get_settings(), "CONTENT_ALLOW_VIDEO_IDS", "abcdefghijk")
    fake_oembed(monkeypatch, offline=True)
    fake_captions(monkeypatch)

    response = TestClient(main_module.app).post(
        "/transcript", json={"url": "https://youtu.be/abcdefghijk"}
    )

    assert response.status_code == 200
    assert response.json()["content_verified"] is True


def test_oembed_outage_without_proof_is_refused(enforced, monkeypatch):
    monkeypatch.setattr(get_settings(), "CONTENT_ALLOW_CHANNELS", "Teacher")
    fake_oembed(monkeypatch, offline=True)
    fake_captions(monkeypatch)

    response = TestClient(main_module.app).post(
        "/transcript", json={"url": "https://youtu.be/abcdefghijk"}
    )

    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "content_not_lecture"
