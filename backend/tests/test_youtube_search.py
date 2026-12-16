import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

import main as main_module
from app.api.routes.youtube_search import get_youtube_search_service
from app.core.config import get_settings
from app.services.youtube_search import (
    SEARCH_URL,
    VIDEOS_URL,
    YouTubeSearchService,
    default_audio_language,
    parse_iso_duration,
    reset_audio_language_cache,
)

FAKE_KEY = "fake-key-that-must-never-appear"

SEARCH_PAGE = {
    "items": [
        {
            "id": {"videoId": "abc12345678"},
            "snippet": {
                "title": "Đạo hàm là gì - Toán học THPT",
                "channelTitle": "Toán học Việt",
                "channelId": "UCtoanhoc000000000000001",
                "thumbnails": {"medium": {"url": "https://img.example/abc.jpg"}},
            },
        },
        {
            "id": {"videoId": "def12345678"},
            "snippet": {
                "title": "React hooks trong 10 phút",
                "channelTitle": "Lập trình cùng Lan",
                "channelId": "UClaptrinh00000000000001",
                "thumbnails": {"default": {"url": "https://img.example/def.jpg"}},
            },
        },
    ],
    "nextPageToken": "next-page",
}

DETAILS_PAGE = {
    "items": [
        {
            "id": "abc12345678",
            "snippet": {
                "title": "Đạo hàm là gì - Toán học THPT",
                "channelTitle": "Toán học Việt",
                "channelId": "UCtoanhoc000000000000001",
                "tags": ["dao ham", "toan hoc"],
            },
            "contentDetails": {"duration": "PT12M30S"},
        },
        {
            "id": "def12345678",
            "snippet": {
                "title": "React hooks trong 10 phút",
                "channelTitle": "Lập trình cùng Lan",
                "channelId": "UClaptrinh00000000000001",
                "tags": ["react", "javascript"],
            },
            "contentDetails": {"duration": "PT10M"},
        },
    ]
}


class FakeResponse:
    def __init__(self, payload: dict, status_code: int = 200) -> None:
        self._payload = payload
        self.status_code = status_code

    def json(self) -> dict:
        return self._payload


class FakeDataApiClient:
    def __init__(
        self,
        *,
        page: dict | None = None,
        details: dict | None = None,
        search_status: int = 200,
        search_error_reason: str = "",
    ) -> None:
        self.page = SEARCH_PAGE if page is None else page
        self.details = DETAILS_PAGE if details is None else details
        self.search_status = search_status
        self.search_error_reason = search_error_reason
        self.calls: list[tuple[str, dict]] = []

    async def get(self, url: str, params: dict) -> FakeResponse:
        self.calls.append((url, dict(params)))
        if url == SEARCH_URL:
            if self.search_status >= 400:
                return FakeResponse(
                    {"error": {"errors": [{"reason": self.search_error_reason}]}},
                    self.search_status,
                )
            return FakeResponse(self.page)
        assert url == VIDEOS_URL
        return FakeResponse(self.details)


@pytest.fixture()
def search_api(client: TestClient, monkeypatch: pytest.MonkeyPatch):
    """Enable search with a fake Data API client; never touch the real key."""
    settings = get_settings()
    monkeypatch.setattr(settings, "YOUTUBE_SEARCH_ENABLED", True)
    monkeypatch.setattr(settings, "YOUTUBE_DATA_API_KEY", SecretStr(FAKE_KEY))
    monkeypatch.setattr(settings, "CONTENT_POLICY", "enforce")
    monkeypatch.setattr(settings, "CONTENT_REQUIRE_ALLOWLIST", True)
    monkeypatch.setattr(settings, "CONTENT_ALLOW_CHANNELS", "")
    monkeypatch.setattr(settings, "CONTENT_ALLOW_VIDEO_IDS", "")
    monkeypatch.setattr(settings, "CONTENT_BLOCK_CHANNELS", "")
    monkeypatch.setattr(settings, "CONTENT_BLOCK_CHANNEL_IDS", "")
    monkeypatch.setattr(settings, "CONTENT_BLOCK_VIDEO_IDS", "")
    monkeypatch.setattr(
        settings,
        "CONTENT_ALLOW_CHANNEL_IDS",
        "UCtoanhoc000000000000001,UClaptrinh00000000000001",
    )

    def install(fake: FakeDataApiClient) -> None:
        service = YouTubeSearchService(settings, fake)
        main_module.app.dependency_overrides[get_youtube_search_service] = lambda: service

    yield install
    main_module.app.dependency_overrides.pop(get_youtube_search_service, None)


def test_search_is_unavailable_without_a_key(client: TestClient) -> None:
    response = client.get("/api/youtube/search", params={"q": "dao ham"})

    assert response.status_code == 200
    body = response.json()
    assert body["unavailable"] is True
    assert body["items"] == []
    assert "dán link" in body["message"]


def test_open_study_returns_unverified_results(
    search_api, client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "CONTENT_STUDY_REQUIRE_ALLOWLIST", None)
    monkeypatch.setattr(settings, "CONTENT_REQUIRE_ALLOWLIST", False)
    monkeypatch.setattr(settings, "CONTENT_ALLOW_CHANNEL_IDS", "")
    fake = FakeDataApiClient()
    search_api(fake)

    response = client.get("/api/youtube/search", params={"q": "toan hoc"})

    assert response.status_code == 200
    body = response.json()
    assert body["unavailable"] is False
    assert len(body["items"]) == 2
    assert {item["fit"] for item in body["items"]} == {"unverified"}
    assert {item["fit_label"] for item in body["items"]} == {"Chưa xác minh"}


def test_search_returns_only_approved_sources(search_api, client: TestClient) -> None:
    fake = FakeDataApiClient()
    search_api(fake)

    response = client.get("/api/youtube/search", params={"q": "toan hoc"})

    assert response.status_code == 200
    body = response.json()
    assert body["unavailable"] is False
    assert body["next_page_token"] == "next-page"
    first, second = body["items"]
    assert first["url"] == "https://www.youtube.com/watch?v=abc12345678"
    assert first["duration_seconds"] == 750
    assert first["topic_label"] == "Toán học"
    assert first["fit"] == "approved"
    assert first["fit_label"] == "Nguồn đã duyệt"
    assert first["fit_reason"] is None
    assert first["channel_id"] == "UCtoanhoc000000000000001"
    assert second["topic_label"] == "Công nghệ thông tin"
    assert FAKE_KEY not in response.text


def test_short_clip_is_hidden_from_search(
    search_api, client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "CONTENT_STUDY_REQUIRE_ALLOWLIST", None)
    monkeypatch.setattr(settings, "CONTENT_REQUIRE_ALLOWLIST", False)
    page = {
        "items": [
            {
                "id": {"videoId": "short000001"},
                "snippet": {"title": "Một mẹo trong 17 giây", "channelTitle": "Mẹo"},
            },
            {
                "id": {"videoId": "lecture0001"},
                "snippet": {"title": "Bài giảng đầy đủ", "channelTitle": "Lớp học"},
            },
        ]
    }
    details = {
        "items": [
            {
                "id": "short000001",
                "snippet": {"title": "Một mẹo trong 17 giây", "channelTitle": "Mẹo"},
                "contentDetails": {"duration": "PT17S"},
            },
            {
                "id": "lecture0001",
                "snippet": {"title": "Bài giảng đầy đủ", "channelTitle": "Lớp học"},
                "contentDetails": {"duration": "PT45M"},
            },
        ]
    }
    search_api(FakeDataApiClient(page=page, details=details))

    body = client.get("/api/youtube/search", params={"q": "bai giang"}).json()

    assert [item["video_id"] for item in body["items"]] == ["lecture0001"]


def test_shorts_hashtag_is_hidden_even_when_long(
    search_api, client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "CONTENT_STUDY_REQUIRE_ALLOWLIST", None)
    monkeypatch.setattr(settings, "CONTENT_REQUIRE_ALLOWLIST", False)
    page = {
        "items": [
            {
                "id": {"videoId": "shorts00001"},
                "snippet": {"title": "Tóm tắt #Shorts", "channelTitle": "Kênh ngắn"},
            }
        ]
    }
    details = {
        "items": [
            {
                "id": "shorts00001",
                "snippet": {"title": "Tóm tắt #Shorts", "channelTitle": "Kênh ngắn"},
                "contentDetails": {"duration": "PT12M"},
            }
        ]
    }
    search_api(FakeDataApiClient(page=page, details=details))

    body = client.get("/api/youtube/search", params={"q": "tom tat"}).json()

    assert body["items"] == []


def test_unapproved_results_are_dropped(
    search_api, client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(
        get_settings(), "CONTENT_ALLOW_CHANNEL_IDS", "UCtoanhoc000000000000001"
    )
    search_api(FakeDataApiClient())

    body = client.get("/api/youtube/search", params={"q": "toan hoc"}).json()

    assert [item["video_id"] for item in body["items"]] == ["abc12345678"]


def test_closed_mode_without_an_allowlist_returns_no_items(
    search_api, client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "CONTENT_ALLOW_CHANNEL_IDS", "")
    monkeypatch.setattr(settings, "CONTENT_ALLOW_CHANNELS", "")
    fake = FakeDataApiClient()
    search_api(fake)

    body = client.get("/api/youtube/search", params={"q": "toan hoc"}).json()

    # ADR 0021 removed the zero-unit guard; closed mode still refuses every
    # result, so the page is empty rather than unavailable.
    assert body["unavailable"] is False
    assert body["items"] == []
    assert "phù hợp" in body["message"]
    assert len(fake.calls) == 2


def test_identical_query_is_served_from_cache(search_api, client: TestClient) -> None:
    fake = FakeDataApiClient()
    search_api(fake)

    for _ in range(2):
        assert client.get("/api/youtube/search", params={"q": "lap trinh"}).status_code == 200

    # One search.list + one videos.list total, not one pair per request.
    assert len(fake.calls) == 2


def test_process_quota_stops_further_searches(
    search_api, client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "YOUTUBE_SEARCH_DAILY_UNITS", 101)
    fake = FakeDataApiClient()
    search_api(fake)

    first = client.get("/api/youtube/search", params={"q": "toan hoc"})
    second = client.get("/api/youtube/search", params={"q": "hoa hoc"})

    assert first.json()["unavailable"] is False
    assert second.json()["unavailable"] is True
    assert "hết hạn mức" in second.json()["message"]
    assert len(fake.calls) == 2


def test_blocklisted_channel_is_never_returned(
    search_api, client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "CONTENT_BLOCK_CHANNELS", "Toán học Việt")
    fake = FakeDataApiClient()
    search_api(fake)

    body = client.get("/api/youtube/search", params={"q": "toan hoc"}).json()

    assert [item["channel"] for item in body["items"]] == ["Lập trình cùng Lan"]


def test_google_quota_error_hides_the_key(search_api, client: TestClient) -> None:
    fake = FakeDataApiClient(search_status=403, search_error_reason="quotaExceeded")
    search_api(fake)

    response = client.get("/api/youtube/search", params={"q": "toan hoc"})
    body = response.json()

    assert body["unavailable"] is True
    assert "hết hạn mức" in body["message"]
    assert FAKE_KEY not in response.text
    assert len(fake.calls) == 1


def test_google_permission_error_tells_the_owner_what_to_fix(
    search_api, client: TestClient
) -> None:
    fake = FakeDataApiClient(search_status=403, search_error_reason="forbidden")
    search_api(fake)

    response = client.get("/api/youtube/search", params={"q": "toan hoc"})
    body = response.json()

    assert body["unavailable"] is True
    assert "API key" in body["message"]
    assert FAKE_KEY not in response.text


def test_short_query_does_not_spend_quota(search_api, client: TestClient) -> None:
    fake = FakeDataApiClient()
    search_api(fake)

    body = client.get("/api/youtube/search", params={"q": "a"}).json()

    assert body["unavailable"] is True
    assert fake.calls == []


@pytest.mark.parametrize(
    ("value", "expected"),
    [("PT12M30S", 750), ("PT1H2M3S", 3723), ("PT45S", 45), ("garbage", None), (None, None)],
)
def test_iso_duration(value, expected) -> None:
    assert parse_iso_duration(value) == expected


class _SyncResponse:
    def __init__(self, payload: dict, status_code: int = 200) -> None:
        self._payload = payload
        self.status_code = status_code

    def json(self) -> dict:
        return self._payload


class _SyncClient:
    """Stands in for ``httpx.get``; the transcript worker is synchronous."""

    def __init__(self, payload: dict, status_code: int = 200) -> None:
        self.payload = payload
        self.status_code = status_code
        self.calls: list[dict] = []

    def get(self, url: str, params: dict) -> _SyncResponse:
        self.calls.append(dict(params))
        return _SyncResponse(self.payload, self.status_code)


def test_default_audio_language_reads_and_caches_the_data_api(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "YOUTUBE_DATA_API_KEY", SecretStr(FAKE_KEY))
    reset_audio_language_cache()
    fake = _SyncClient({"items": [{"snippet": {"defaultAudioLanguage": "en-US"}}]})

    assert default_audio_language("abc12345678", client=fake) == "en-US"
    assert default_audio_language("abc12345678", client=fake) == "en-US"

    # The second call is answered from the cache, so it costs no quota.
    assert len(fake.calls) == 1
    assert fake.calls[0]["part"] == "snippet"
    assert fake.calls[0]["key"] == FAKE_KEY


def test_default_audio_language_degrades_to_none(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "YOUTUBE_DATA_API_KEY", SecretStr(FAKE_KEY))

    reset_audio_language_cache()
    assert default_audio_language("abc12345678", client=_SyncClient({"items": []})) is None

    reset_audio_language_cache()
    forbidden = _SyncClient({"error": {}}, status_code=403)
    assert default_audio_language("def12345678", client=forbidden) is None


def test_default_audio_language_needs_a_key(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "YOUTUBE_DATA_API_KEY", None)
    reset_audio_language_cache()
    fake = _SyncClient({"items": [{"snippet": {"defaultAudioLanguage": "en"}}]})

    assert default_audio_language("abc12345678", client=fake) is None
    assert fake.calls == []
