import pytest
from fastapi.testclient import TestClient

import main as main_module
import transcript as transcript_module
from transcript import (
    TranscriptError,
    _select_transcript,
    extract_video_id,
    list_transcript_languages,
)

client = TestClient(main_module.app)


def test_extract_video_id_accepts_common_youtube_links():
    cases = [
        ("https://www.youtube.com/watch?v=abcdefghijk", "abcdefghijk"),
        ("https://youtu.be/abcdefghijk?t=42", "abcdefghijk"),
        ("youtube.com/shorts/abcdefghijk", "abcdefghijk"),
        ("https://youtube.com/live/abcdefghijk", "abcdefghijk"),
        ("https://www.youtube-nocookie.com/embed/abcdefghijk", "abcdefghijk"),
        ("https://m.youtube.com/watch?v=abcdefghijk&t=10", "abcdefghijk"),
        ("https://music.youtube.com/watch?v=abcdefghijk", "abcdefghijk"),
        ("https://www.youtube.com/v/abcdefghijk", "abcdefghijk"),
        ("https://www.youtube.com/watch?v=abcdefghijk", "abcdefghijk"),
        ("abcdefghijk", "abcdefghijk"),
    ]

    for url, expected in cases:
        assert extract_video_id(url) == expected


def test_extract_video_id_rejects_non_youtube_and_malformed_links():
    assert extract_video_id("https://example.com/watch?v=abcdefghijk") is None
    assert extract_video_id("https://youtube.com.evil.test/watch?v=abcdefghijk") is None
    assert extract_video_id("https://youtu.be/too-short") is None
    assert extract_video_id("") is None


class _FakeTranscript:
    def __init__(self, language_code: str, is_generated: bool):
        self.language_code = language_code
        self.is_generated = is_generated


class _FakeListing:
    def __init__(self, transcripts):
        self.video_id = "abcdefghijk"
        self._transcripts = transcripts

    def __iter__(self):
        return iter(self._transcripts)


def test_select_transcript_prefers_the_original_language_over_translations():
    translation_ar = _FakeTranscript("ar", False)
    manual_en = _FakeTranscript("en", False)
    generated_en = _FakeTranscript("en", True)
    listing = _FakeListing([translation_ar, manual_en, generated_en])

    # aircAruvnKk: thirty community translations are listed before the
    # original, so picking transcripts[0] read an English lecture in Arabic.
    assert _select_transcript(listing, None, "en-US") is manual_en


def test_select_transcript_uses_the_generated_track_when_the_original_is_unknown():
    translation_ar = _FakeTranscript("ar", False)
    generated_en = _FakeTranscript("en", True)
    listing = _FakeListing([translation_ar, generated_en])

    # Auto captions are always in the audio's own language: the safe fallback
    # when the Data API cannot name the original.
    assert _select_transcript(listing, None) is generated_en


def test_select_transcript_keeps_the_first_manual_track_as_a_last_resort():
    manual_ar = _FakeTranscript("ar", False)
    manual_vi = _FakeTranscript("vi", False)
    listing = _FakeListing([manual_ar, manual_vi])

    # Nothing distinguishes the languages here; keep the old fallback.
    assert _select_transcript(listing, None) is manual_ar


def test_select_transcript_uses_original_language_when_only_generated():
    generated_vi = _FakeTranscript("vi", True)
    listing = _FakeListing([generated_vi])

    # The Vietnamese auto track must win over a missing English one.
    assert _select_transcript(listing, "en") is generated_vi


def test_select_transcript_honours_an_explicit_language():
    manual_en = _FakeTranscript("en", False)
    generated_vi = _FakeTranscript("vi", True)
    listing = _FakeListing([manual_en, generated_vi])

    assert _select_transcript(listing, "vi") is generated_vi


def test_transcript_endpoint_returns_a_stable_error_code(monkeypatch):
    def fail(_url: str):
        raise TranscriptError("no_transcript", "No usable captions.", 422)

    monkeypatch.setattr(main_module, "fetch_transcript", fail)

    response = client.post(
        "/transcript", json={"url": "https://youtu.be/abcdefghijk"}
    )

    assert response.status_code == 422
    assert response.json()["detail"] == {
        "code": "no_transcript",
        "message": "No usable captions.",
    }


class _FakeResponse:
    def __init__(self, status_code: int, payload: dict | None = None):
        self.status_code = status_code
        self._payload = payload or {}

    def json(self):
        return self._payload


class _FakeAsyncClient:
    status_code = 200
    payload: dict = {}

    def __init__(self, *args, **kwargs):
        pass

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False

    async def get(self, _url, params=None):
        return _FakeResponse(self.status_code, self.payload)


def test_video_info_rejects_a_non_youtube_url():
    response = client.get("/video-info", params={"url": "https://example.com/x"})

    assert response.status_code == 400
    assert response.json()["detail"]["code"] == "invalid_url"


def test_video_info_reports_embeddable_video(monkeypatch):
    class EmbeddableClient(_FakeAsyncClient):
        status_code = 200
        payload = {
            "title": "A lecture",
            "author_name": "Teacher",
            "thumbnail_url": "https://img.example/thumb.jpg",
        }

    monkeypatch.setattr(main_module.httpx, "AsyncClient", EmbeddableClient)

    body = client.get(
        "/video-info", params={"url": "https://youtu.be/abcdefghijk"}
    ).json()

    assert body["video_id"] == "abcdefghijk"
    assert body["embeddable"] is True
    assert body["checked"] is True
    assert body["title"] == "A lecture"


@pytest.mark.parametrize("status_code", [400, 401, 403, 404])
def test_video_info_detects_blocked_embedding(monkeypatch, status_code):
    class BlockedClient(_FakeAsyncClient):
        pass

    BlockedClient.status_code = status_code

    monkeypatch.setattr(main_module.httpx, "AsyncClient", BlockedClient)

    body = client.get(
        "/video-info", params={"url": "https://youtu.be/abcdefghijk"}
    ).json()

    assert body["embeddable"] is False
    assert body["reason"] == "not_embeddable"


class _LangTrack:
    """A caption track with the fields the language picker and fetch need."""

    def __init__(self, code, name, generated, entries=None):
        self.language_code = code
        self.language = name
        self.is_generated = generated
        self._entries = entries or []

    def fetch(self):
        return self._entries


def _fake_api(tracks):
    class FakeApi:
        def list(self, video_id):
            assert video_id == "abcdefghijk"
            return _FakeListing(tracks)

    return FakeApi


class _Line:
    """The shape ``youtube_transcript_api`` yields per caption line."""

    def __init__(self, start: float, duration: float, text: str):
        self.start = start
        self.duration = duration
        self.text = text


def test_fetch_transcript_resolves_the_original_language_before_picking(monkeypatch):
    arabic = _LangTrack("ar", "Arabic", False, entries=[_Line(0.0, 2.0, "مرحبا")])
    english = _LangTrack("en", "English", False, entries=[_Line(0.0, 2.0, "hello")])

    monkeypatch.setattr(
        transcript_module, "YouTubeTranscriptApi", _fake_api([arabic, english])
    )
    monkeypatch.setattr(
        transcript_module,
        "_original_language_resolver",
        lambda video_id: "en-US" if video_id == "abcdefghijk" else None,
    )

    result = transcript_module.fetch_transcript("https://youtu.be/abcdefghijk")

    assert result.language == "en"
    assert [entry["text"] for entry in result.entries] == ["hello"]


def test_fetch_transcript_skips_the_lookup_for_an_explicit_language(monkeypatch):
    called: list[str] = []
    arabic = _LangTrack("ar", "Arabic", False, entries=[_Line(0.0, 2.0, "مرحبا")])
    english = _LangTrack("en", "English", False, entries=[_Line(0.0, 2.0, "hello")])

    monkeypatch.setattr(
        transcript_module, "YouTubeTranscriptApi", _fake_api([arabic, english])
    )
    monkeypatch.setattr(
        transcript_module,
        "_original_language_resolver",
        lambda video_id: called.append(video_id) or "en-US",
    )

    result = transcript_module.fetch_transcript("https://youtu.be/abcdefghijk", "ar")

    assert result.language == "ar"
    assert called == []


def test_list_transcript_languages_prefers_manual_and_dedupes(monkeypatch):
    tracks = [
        _LangTrack("vi", "Vietnamese", True),
        _LangTrack("en", "English", False),
        _LangTrack("en", "English duplicate", True),
        _LangTrack("", "Unknown", False),
    ]
    monkeypatch.setattr(transcript_module, "YouTubeTranscriptApi", _fake_api(tracks))

    items = list_transcript_languages("https://youtu.be/abcdefghijk")

    # Codes are lower-cased, blank codes are skipped and duplicates collapse.
    assert [item["code"] for item in items] == ["en", "vi"]
    # Manual tracks come before auto-generated ones.
    assert items[0]["generated"] is False
    assert items[1]["generated"] is True
    assert items[0]["name"] == "English"


def test_list_transcript_languages_rejects_a_non_youtube_url():
    with pytest.raises(TranscriptError) as caught:
        list_transcript_languages("https://example.com/watch?v=abcdefghijk")
    assert caught.value.code == "invalid_url"


def test_languages_endpoint_returns_tracks(monkeypatch):
    items = [{"code": "vi", "name": "Vietnamese", "generated": False}]
    monkeypatch.setattr(main_module, "list_transcript_languages", lambda _url: items)

    response = client.get(
        "/transcript/languages", params={"url": "https://youtu.be/abcdefghijk"}
    )

    assert response.status_code == 200
    assert response.json() == {"items": items}


def test_languages_endpoint_reports_a_bad_link(monkeypatch):
    def fail(_url):
        raise TranscriptError("invalid_url", "That is not a YouTube video link.", 400)

    monkeypatch.setattr(main_module, "list_transcript_languages", fail)

    response = client.get("/transcript/languages", params={"url": "nope"})

    assert response.status_code == 400
    assert response.json()["detail"]["code"] == "invalid_url"


def test_switching_language_replaces_captions_only(monkeypatch):
    calls: list[str | None] = []

    def fake_fetch(url, lang=None):
        calls.append(lang)
        if lang == "en":
            return ([{"start": 0.0, "duration": 2.0, "text": "hello"}], "en")
        return ([{"start": 0.0, "duration": 2.0, "text": "xin chào"}], "vi")

    monkeypatch.setattr(main_module, "fetch_transcript", fake_fetch)

    async def fake_title(_url):
        return "Bài giảng"

    monkeypatch.setattr(main_module, "_fetch_youtube_title", fake_title)

    created = client.post(
        "/transcript", json={"url": "https://youtu.be/abcdefghijk"}
    ).json()
    session_id = created["session_id"]
    assert created["language"] == "vi"

    # A node already on the map must survive the caption swap.
    nodes = [{"id": "n1", "parentId": None, "label": "Root", "time": 0.0}]
    main_module.sessions[session_id]["nodes"] = nodes
    main_module.sessions[session_id]["markdown"] = "# Root"

    response = client.post(
        "/transcript", json={"session_id": session_id, "language": "en"}
    )

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["language"] == "en"
    assert body["transcript"] == [
        {"start": 0.0, "duration": 2.0, "text": "hello"}
    ]
    assert body["nodes"] == nodes
    assert body["markdown"] == "# Root"
    assert calls == [None, "en"]


def test_switching_language_requires_a_live_session():
    response = client.post(
        "/transcript", json={"session_id": "gone", "language": "en"}
    )

    assert response.status_code == 404
    assert response.json()["detail"]["code"] == "session_lost"


def test_track_endpoint_reads_a_second_language_without_a_session(monkeypatch):
    calls: list[str | None] = []

    def fake_fetch(_url, lang=None):
        calls.append(lang)
        return ([{"start": 0.0, "duration": 2.0, "text": "hello"}], "en")

    monkeypatch.setattr(main_module, "fetch_transcript", fake_fetch)

    response = client.get(
        "/transcript/track",
        params={"url": "https://youtu.be/abcdefghijk", "language": "en"},
    )

    assert response.status_code == 200
    assert response.json()["language"] == "en"
    assert response.json()["transcript"][0]["text"] == "hello"
    assert calls == ["en"]


def test_track_endpoint_reports_a_caption_failure(monkeypatch):
    def fail(_url, _lang=None):
        raise TranscriptError("no_transcript", "No captions.", 404)

    monkeypatch.setattr(main_module, "fetch_transcript", fail)

    response = client.get(
        "/transcript/track",
        params={"url": "https://youtu.be/abcdefghijk", "language": "en"},
    )

    assert response.status_code == 404
    assert response.json()["detail"]["code"] == "no_transcript"
