"""ADR 0016: server-side YouTube search with a hard Data API budget.

The browser never sees the key. Each successful page costs 100 units for
``search.list`` and 1 for ``videos.list``; results are cached briefly and the
whole process shares a daily cap. Anything that fails (no key, no permission,
network error) degrades to ``unavailable`` so the existing paste-a-link box
still works.
"""

from __future__ import annotations

import asyncio
import re
import time
from collections import OrderedDict
from typing import Any

import httpx

from app.core.config import Settings, get_settings
from app.schemas.youtube_search import SearchResponse, SearchResult
from app.services import content_policy, video_topics
from app.services.rate_limit import youtube_quota
from app.utils.text import normalize_search_text

SEARCH_URL = "https://www.googleapis.com/youtube/v3/search"
VIDEOS_URL = "https://www.googleapis.com/youtube/v3/videos"
SEARCH_UNITS = 100
VIDEOS_UNITS = 1
MAX_CACHE_ENTRIES = 200

_DURATION = re.compile(r"PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?")
_CACHE: OrderedDict[str, tuple[float, SearchResponse]] = OrderedDict()
_CACHE_LOCK = asyncio.Lock()
# Serialise fetches: concurrent identical searches must not burn the same quota
# twice before the first response lands in the cache.
_FETCH_LOCK = asyncio.Lock()


def reset_search_cache() -> None:
    """Drop every cached page (tests and operator use)."""
    _CACHE.clear()


def parse_iso_duration(value: Any) -> int | None:
    """Turn ``PT1H2M3S`` into seconds; malformed or zero values are unknown."""
    if not isinstance(value, str):
        return None
    match = _DURATION.fullmatch(value.strip())
    if not match:
        return None
    hours, minutes, seconds = (int(part or 0) for part in match.groups())
    total = hours * 3600 + minutes * 60 + seconds
    return total or None


async def fetch_channel_id(
    video_id: str,
    settings: Settings | None = None,
    client: Any = None,
) -> str | None:
    """Resolve a video's channel id with one ``videos.list`` call (1 unit).

    oEmbed returns a channel *name* but not its stable ``UC…`` id. The allowlist
    prefers ids because a channel can rename itself, so a pasted link is
    resolved here when a Data API key is configured. No key, no network call,
    no failure: the gate then falls back to a video-id or name match.
    """

    cfg = settings or get_settings()
    if not cfg.YOUTUBE_DATA_API_KEY:
        return None
    # One unit per paste is small but not free; refuse the lookup rather than
    # overspend the shared daily cap. The gate then falls back to a video-id or
    # channel-name match instead of failing the request.
    allowed, _ = youtube_quota.consume_units(
        "youtube_search:global", 1, int(cfg.YOUTUBE_SEARCH_DAILY_UNITS)
    )
    if not allowed:
        return None
    key = cfg.YOUTUBE_DATA_API_KEY.get_secret_value()
    try:
        if client is not None:
            response = await client.get(
                VIDEOS_URL,
                params={"part": "snippet", "id": video_id, "key": key},
            )
        else:
            async with httpx.AsyncClient(timeout=5.0) as http:
                response = await http.get(
                    VIDEOS_URL,
                    params={"part": "snippet", "id": video_id, "key": key},
                )
        if response.status_code >= 400:
            return None
        payload = response.json()
    except Exception:
        # Never surface the exception: httpx URLs contain the key.
        return None
    items = payload.get("items", []) if isinstance(payload, dict) else []
    if not isinstance(items, list) or not items:
        return None
    snippet = items[0].get("snippet", {}) if isinstance(items[0], dict) else {}
    channel_id = snippet.get("channelId") if isinstance(snippet, dict) else None
    return channel_id if isinstance(channel_id, str) and channel_id else None


AUDIO_LANGUAGE_TTL_SECONDS = 6 * 3600
_AUDIO_LANGUAGE_MAX_ENTRIES = 500
_AUDIO_LANGUAGE_CACHE: OrderedDict[str, tuple[float, str | None]] = OrderedDict()


def reset_audio_language_cache() -> None:
    """Drop cached answers (tests and operator use)."""

    _AUDIO_LANGUAGE_CACHE.clear()


def default_audio_language(
    video_id: str,
    settings: Settings | None = None,
    client: Any = None,
) -> str | None:
    """The language the video was recorded in (``en-US``), or None.

    One ``videos.list`` unit. Synchronous on purpose: the transcript client runs
    in a worker thread and calls this before it picks a caption track. Every
    failure (no key, no quota, network, no ``defaultAudioLanguage``) degrades to
    None so the caller can fall back to the generated track, which is also in
    the original language.
    """

    cfg = settings or get_settings()
    key = cfg.YOUTUBE_DATA_API_KEY
    if key is None:
        return None

    now = time.monotonic()
    cached = _AUDIO_LANGUAGE_CACHE.get(video_id)
    if cached is not None and now - cached[0] < AUDIO_LANGUAGE_TTL_SECONDS:
        _AUDIO_LANGUAGE_CACHE.move_to_end(video_id)
        return cached[1]

    allowed, _ = youtube_quota.consume_units(
        "youtube_search:global", 1, int(cfg.YOUTUBE_SEARCH_DAILY_UNITS)
    )
    if not allowed:
        return None

    params = {"part": "snippet", "id": video_id, "key": key.get_secret_value()}
    try:
        if client is not None:
            response = client.get(VIDEOS_URL, params=params)
        else:
            response = httpx.get(VIDEOS_URL, params=params, timeout=4.0)
        if response.status_code >= 400:
            return None
        payload = response.json()
    except Exception:
        # Never surface the exception: httpx URLs contain the key.
        return None

    items = payload.get("items", []) if isinstance(payload, dict) else []
    if not items or not isinstance(items[0], dict):
        return None
    snippet = items[0].get("snippet", {})
    language = snippet.get("defaultAudioLanguage") or snippet.get("defaultLanguage")
    value = language.strip() if isinstance(language, str) and language.strip() else None

    _AUDIO_LANGUAGE_CACHE[video_id] = (now, value)
    while len(_AUDIO_LANGUAGE_CACHE) > _AUDIO_LANGUAGE_MAX_ENTRIES:
        _AUDIO_LANGUAGE_CACHE.popitem(last=False)
    return value


def _decision(
    video_id: str,
    title: str,
    channel: str,
    channel_id: str | None,
    settings: Settings,
) -> content_policy.Decision:
    """Run the same gate the paste flow uses, and keep its verdict.

    Search must not return a blocked video, but an unverified result is a
    legitimate study suggestion under ADR 0021. The decision carries the tier
    so the UI can say ``Chưa xác minh`` instead of pretending everything is
    approved.
    """

    return content_policy.evaluate(
        content_policy.VideoMetadata(
            video_id=video_id,
            title=title,
            author_name=channel,
            channel_id=channel_id,
            # The Data API confirmed the video exists and supplied its title.
            oembed_checked=bool(title),
        ),
        settings,
    )


class YouTubeSearchService:
    """Fetch one search page and shape it for the UI.

    ``client`` is injectable so tests use a fake with ``.get(url, params)``.
    No client is created until a search actually runs.
    """

    def __init__(self, settings: Settings | None = None, client: Any = None) -> None:
        self.settings = settings or get_settings()
        self._client = client

    @property
    def available(self) -> bool:
        return bool(self.settings.YOUTUBE_SEARCH_ENABLED and self.settings.YOUTUBE_DATA_API_KEY)

    @property
    def _api_key(self) -> str:
        key = self.settings.YOUTUBE_DATA_API_KEY
        return key.get_secret_value() if key is not None else ""

    async def _get(self, url: str, params: dict[str, Any]) -> Any:
        if self._client is not None:
            return await self._client.get(url, params=params)
        async with httpx.AsyncClient(timeout=8.0) as client:
            return await client.get(url, params=params)

    async def search(self, query: str, page_token: str | None = None) -> SearchResponse:
        if not self.available:
            return SearchResponse(
                unavailable=True,
                message="Tìm kiếm chưa được bật. Bạn vẫn có thể dán link YouTube để học.",
            )
        normalized = normalize_search_text(query)
        if len(normalized) < 2:
            return SearchResponse(
                unavailable=True, message="Nhập ít nhất 2 ký tự để tìm video."
            )
        # ADR 0021: an empty allowlist no longer means search is useless. Open
        # study can play an unapproved result, so the old "spend zero units"
        # guard would only hide sources the learner can already paste.
        limit = max(1, min(20, int(self.settings.YOUTUBE_SEARCH_MAX_RESULTS)))
        cache_key = f"{normalized}|{page_token or ''}|{limit}"
        ttl = max(0, int(self.settings.YOUTUBE_SEARCH_CACHE_TTL_SECONDS))
        cached = _CACHE.get(cache_key)
        if cached is not None and time.monotonic() - cached[0] < ttl:
            return cached[1]

        async with _FETCH_LOCK:
            cached = _CACHE.get(cache_key)
            if cached is not None and time.monotonic() - cached[0] < ttl:
                return cached[1]

            allowed, _ = youtube_quota.consume_units(
                "youtube_search:global",
                SEARCH_UNITS + VIDEOS_UNITS,
                int(self.settings.YOUTUBE_SEARCH_DAILY_UNITS),
            )
            if not allowed:
                return SearchResponse(
                    unavailable=True,
                    message="Hôm nay đã hết hạn mức tìm kiếm YouTube. Dán link video để tiếp tục.",
                )

            params: dict[str, Any] = {
                "part": "snippet",
                "type": "video",
                "maxResults": limit,
                "q": normalized,
                "key": self._api_key,
            }
            if page_token:
                params["pageToken"] = page_token
            try:
                search_response = await self._get(SEARCH_URL, params)
                if search_response.status_code >= 400:
                    return self._http_failure(search_response)
                search_payload = search_response.json()
                video_ids = self._video_ids(search_payload)
                details_payload: dict[str, Any] = {"items": []}
                if video_ids:
                    details_response = await self._get(
                        VIDEOS_URL,
                        {
                            "part": "snippet,contentDetails",
                            "id": ",".join(video_ids),
                            "key": self._api_key,
                        },
                    )
                    if details_response.status_code >= 400:
                        return self._http_failure(details_response)
                    details_payload = details_response.json()
            except Exception:
                # Never surface the exception: httpx URLs contain the API key.
                return SearchResponse(
                    unavailable=True,
                    message="Không kết nối được với YouTube. Dán link video để tiếp tục.",
                )

            result = SearchResponse(
                items=self._results(query, search_payload, details_payload),
                next_page_token=self._next_page_token(search_payload),
            )
            if not result.items:
                result.message = (
                    "Không có video nào phù hợp. Thử từ khoá khác hoặc dán "
                    "link video."
                )
            _CACHE[cache_key] = (time.monotonic(), result)
            _CACHE.move_to_end(cache_key)
            while len(_CACHE) > MAX_CACHE_ENTRIES:
                _CACHE.popitem(last=False)
            return result

    @staticmethod
    def _http_failure(response: Any) -> SearchResponse:
        # Only a stable reason code is inspected; the body is never returned,
        # because error URLs can echo the query string that holds the key.
        reason = ""
        try:
            errors = response.json().get("error", {}).get("errors", [])
            if errors and isinstance(errors[0], dict):
                reason = str(errors[0].get("reason", ""))
        except Exception:
            pass
        if reason == "quotaExceeded":
            message = "Hôm nay đã hết hạn mức tìm kiếm YouTube. Dán link video để tiếp tục."
        elif response.status_code in (401, 403) or reason in {
            "forbidden",
            "keyInvalid",
            "accessNotConfigured",
            "ipRefererBlocked",
        }:
            # The owner has to fix this in Google Cloud: the YouTube Data API
            # is off, or the key is restricted to another referrer/IP/app.
            message = (
                "YouTube từ chối API key. Bật YouTube Data API v3 và bỏ giới hạn "
                "referrer/IP của key, hoặc dán link video để tiếp tục."
            )
        else:
            message = "YouTube chưa trả về kết quả. Dán link video để tiếp tục."
        return SearchResponse(unavailable=True, message=message)

    @staticmethod
    def _video_ids(payload: Any) -> list[str]:
        items = payload.get("items", []) if isinstance(payload, dict) else []
        ids: list[str] = []
        for item in items:
            if not isinstance(item, dict):
                continue
            video_id = item.get("id", {})
            video_id = video_id.get("videoId") if isinstance(video_id, dict) else video_id
            if isinstance(video_id, str) and video_id not in ids:
                ids.append(video_id)
        return ids

    @staticmethod
    def _next_page_token(payload: Any) -> str | None:
        if not isinstance(payload, dict):
            return None
        token = payload.get("nextPageToken")
        return token if isinstance(token, str) and token else None

    def _is_short_clip(self, title: str, duration: int | None) -> bool:
        if "#shorts" in title.casefold() or "#short" in title.casefold():
            return True
        minimum = max(0, int(self.settings.YOUTUBE_SEARCH_MIN_DURATION_SECONDS))
        return minimum > 0 and duration is not None and duration < minimum

    def _results(
        self, query: str, search_payload: Any, details_payload: Any
    ) -> list[SearchResult]:
        details: dict[str, dict[str, Any]] = {}
        raw_details = details_payload.get("items", []) if isinstance(details_payload, dict) else []
        for item in raw_details:
            if isinstance(item, dict) and isinstance(item.get("id"), str):
                details[item["id"]] = item

        results: list[SearchResult] = []
        raw_items = search_payload.get("items", []) if isinstance(search_payload, dict) else []
        for item in raw_items:
            if not isinstance(item, dict):
                continue
            identifiers = item.get("id", {})
            video_id = (
                identifiers.get("videoId") if isinstance(identifiers, dict) else identifiers
            )
            if not isinstance(video_id, str) or not video_id:
                continue
            snippet = item.get("snippet", {}) if isinstance(item.get("snippet"), dict) else {}
            detail = details.get(video_id, {})
            detail_snippet = (
                detail.get("snippet", {}) if isinstance(detail.get("snippet"), dict) else {}
            )
            title = str(
                detail_snippet.get("title") or snippet.get("title") or "Video YouTube"
            )
            channel = str(
                detail_snippet.get("channelTitle") or snippet.get("channelTitle") or ""
            )
            channel_id = detail_snippet.get("channelId") or snippet.get("channelId")
            channel_id = channel_id if isinstance(channel_id, str) and channel_id else None
            thumbnails = snippet.get("thumbnails", {})
            thumbnail = None
            if isinstance(thumbnails, dict):
                for size in ("medium", "default", "high"):
                    candidate = thumbnails.get(size, {})
                    if isinstance(candidate, dict) and isinstance(candidate.get("url"), str):
                        thumbnail = candidate["url"]
                        break
            duration = parse_iso_duration(detail.get("contentDetails", {}).get("duration"))
            if self._is_short_clip(title, duration):
                # A Short or a trailer is not a lecture; keeping it pushes the
                # useful result off the page and wastes the learner's click.
                continue
            raw_tags = detail_snippet.get("tags", [])
            tags = (
                tuple(tag for tag in raw_tags if isinstance(tag, str))
                if isinstance(raw_tags, list)
                else ()
            )
            topic = video_topics.classify(query, title, channel, tags)
            decision = _decision(video_id, title, channel, channel_id, self.settings)
            if not decision.allowed:
                # Blocked sources are noise, not a suggestion.
                continue
            verified = decision.verified
            results.append(
                SearchResult(
                    video_id=video_id,
                    url=f"https://www.youtube.com/watch?v={video_id}",
                    title=title,
                    channel=channel,
                    channel_id=channel_id,
                    thumbnail=thumbnail,
                    duration_seconds=duration,
                    topic_code=topic["code"],
                    topic_label=topic["label"],
                    fit="approved" if verified else "unverified",
                    fit_label="Nguồn đã duyệt" if verified else "Chưa xác minh",
                    fit_reason=None,
                )
            )
        return results
