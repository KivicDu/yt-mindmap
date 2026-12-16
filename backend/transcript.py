"""Turn a YouTube link into a list of caption cues.

Two things this module deliberately does *not* do:

* it never asks YouTube for a specific language only – the mind map is built
  from the language the video was recorded in, so a Vietnamese lecture uses
  its Vietnamese captions instead of failing on a missing English track;
* it never lets the upstream library's stack-trace-ish messages reach the
  browser. Every failure is re-raised as ``TranscriptError`` with a small,
  stable ``code`` that the frontend can translate.

Picking the *original* track is harder than it looks. A popular video carries
dozens of community translations, all of them listed as "manual" tracks, and
the listing is sorted by language name – so ``transcripts[0]`` is Arabic for an
English lecture. ``main`` therefore installs a resolver that asks the YouTube
Data API for ``defaultAudioLanguage``; when that is unavailable the generated
track wins, because auto-captions are always in the audio's own language.
"""

import re
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from typing import Any
from urllib.parse import parse_qs, urlsplit

from youtube_transcript_api import YouTubeTranscriptApi
from youtube_transcript_api._errors import (
    AgeRestricted,
    InvalidVideoId,
    IpBlocked,
    NoTranscriptFound,
    PoTokenRequired,
    RequestBlocked,
    TranscriptsDisabled,
    VideoUnavailable,
    VideoUnplayable,
    YouTubeDataUnparsable,
    YouTubeRequestFailed,
    YouTubeTranscriptApiException,
)

VIDEO_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")

_YOUTUBE_HOSTS = {
    "youtube.com",
    "m.youtube.com",
    "music.youtube.com",
    "youtube-nocookie.com",
    "youtu.be",
}

# Path prefixes that carry the id in the next segment: /shorts/<id>, /embed/<id>,
# /live/<id>, /v/<id> (legacy) and /e/<id> (legacy embed).
_VIDEO_PATH_PREFIXES = {"shorts", "embed", "live", "v", "e"}


class TranscriptError(Exception):
    """A caption failure with a code the UI can present in the user's language."""

    def __init__(self, code: str, message: str, status_code: int = 422):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


def extract_video_id(value: str | None) -> str | None:
    """Return the 11-character id from any common YouTube URL (or a bare id).

    Accepts ``watch?v=``, ``youtu.be/``, ``shorts/``, ``embed/``, ``live/``,
    ``v/``, ``m.``/``music.`` subdomains and URLs without a scheme. Returns
    ``None`` for anything else so callers can show a "wrong link" hint instead
    of asking YouTube about garbage.
    """

    if not value:
        return None

    candidate = value.strip()
    if VIDEO_ID_RE.fullmatch(candidate):
        return candidate

    if not re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*://", candidate):
        candidate = f"https://{candidate}"

    try:
        parsed = urlsplit(candidate)
    except ValueError:
        return None

    host = (parsed.hostname or "").lower()
    if host.startswith("www."):
        host = host[4:]
    if host not in _YOUTUBE_HOSTS:
        return None

    if host == "youtu.be":
        segment = _first_segment(parsed.path)
        return segment if segment and VIDEO_ID_RE.fullmatch(segment) else None

    # /watch?v=<id>, and the odd /watch/attribution links that carry ?v=.
    query_id = parse_qs(parsed.query).get("v", [""])[0]
    if VIDEO_ID_RE.fullmatch(query_id):
        return query_id

    segments = [part for part in parsed.path.split("/") if part]
    if len(segments) >= 2 and segments[0].lower() in _VIDEO_PATH_PREFIXES:
        segment = segments[1]
        return segment if VIDEO_ID_RE.fullmatch(segment) else None

    return None


def _first_segment(path: str) -> str | None:
    segments = [part for part in path.split("/") if part]
    return segments[0] if segments else None


# ``main`` installs a lookup that asks the Data API for the video's original
# audio language. It stays a hook (not an import) so unit tests never open a
# socket, and so this module keeps working when no API key is configured.
OriginalLanguageResolver = Callable[[str], str | None]

_original_language_resolver: OriginalLanguageResolver | None = None


def set_original_language_resolver(resolver: OriginalLanguageResolver | None) -> None:
    """Install (or clear) the original-audio-language lookup used on fetch."""

    global _original_language_resolver
    _original_language_resolver = resolver


def _resolve_original_language(video_id: str) -> str | None:
    """Best-effort, never fatal: a failed lookup only costs us the heuristic."""

    if _original_language_resolver is None:
        return None
    try:
        return _original_language_resolver(video_id)
    except Exception:  # noqa: BLE001 - a hint, not a requirement
        return None


def _matches(code: str | None, wanted: str | None) -> bool:
    """``en-US`` matches ``en``, ``zh-Hans`` matches ``zh``, nothing matches ``""``."""

    left = (code or "").strip().lower()
    right = (wanted or "").strip().lower()
    if not left or not right:
        return False
    return left == right or left.split("-")[0] == right.split("-")[0]


def _select_transcript(listing, lang: str | None, original_language: str | None = None):
    """Pick the track the map should be built from.

    Order of preference:

    1. the language the learner asked for (bilingual picker, caption switch);
    2. the video's original audio language – manual before generated, because
       a creator's own captions beat speech recognition;
    3. the generated track, which is always in the original audio language;
    4. the first manual track, then whatever the listing happens to start with.

    Step 3 is the fix for community translations: they are listed as manual
    tracks and would otherwise win by alphabetical accident (Arabic before
    English), leaving every generated label ungrounded against the wrong text.
    """

    transcripts = list(listing)
    if not transcripts:
        raise NoTranscriptFound(
            getattr(listing, "video_id", "unknown"), [lang or "original"], listing
        )

    def generated(track) -> bool:
        return bool(getattr(track, "is_generated", False))

    if lang:
        for transcript in transcripts:
            if _matches(transcript.language_code, lang) and not generated(transcript):
                return transcript
        for transcript in transcripts:
            if _matches(transcript.language_code, lang):
                return transcript

    if original_language:
        for transcript in transcripts:
            if _matches(transcript.language_code, original_language) and not generated(
                transcript
            ):
                return transcript
        for transcript in transcripts:
            if _matches(transcript.language_code, original_language):
                return transcript

    for transcript in transcripts:
        if generated(transcript):
            return transcript

    for transcript in transcripts:
        if not generated(transcript):
            return transcript

    return transcripts[0]


def _as_transcript_error(error: Exception) -> TranscriptError:
    """Map the library's exception tree onto codes the frontend understands."""

    if isinstance(error, TranscriptError):
        return error
    if isinstance(error, InvalidVideoId):
        return TranscriptError(
            "invalid_video_id", "That link does not contain a usable video id.", 400
        )
    if isinstance(error, TranscriptsDisabled):
        return TranscriptError(
            "transcripts_disabled",
            "Captions are turned off for this video.",
        )
    if isinstance(error, NoTranscriptFound):
        return TranscriptError(
            "no_transcript",
            "This video has no captions in a language we can use.",
        )
    if isinstance(error, AgeRestricted):
        return TranscriptError(
            "age_restricted",
            "This video is age-restricted and cannot be read without signing in.",
            403,
        )
    if isinstance(error, IpBlocked):
        return TranscriptError(
            "ip_blocked",
            "YouTube is blocking this server's IP address.",
            429,
        )
    if isinstance(error, PoTokenRequired):
        return TranscriptError(
            "po_token_required",
            "YouTube now requires a proof-of-origin token for this video.",
            403,
        )
    if isinstance(error, RequestBlocked):
        return TranscriptError(
            "request_blocked",
            "YouTube is rate-limiting requests from this server.",
            429,
        )
    if isinstance(error, VideoUnavailable):
        return TranscriptError(
            "video_unavailable",
            "The video is private, deleted or not available in this region.",
            404,
        )
    if isinstance(error, VideoUnplayable):
        return TranscriptError(
            "video_unplayable",
            "YouTube refuses to serve this video to the server.",
            404,
        )
    if isinstance(error, YouTubeDataUnparsable):
        return TranscriptError(
            "youtube_unparsable",
            "YouTube returned a page this client could not read.",
            502,
        )
    if isinstance(error, YouTubeRequestFailed):
        return TranscriptError(
            "youtube_unreachable",
            "The request to YouTube failed.",
            502,
        )
    if isinstance(error, YouTubeTranscriptApiException):
        return TranscriptError(
            "youtube_error",
            "YouTube rejected the request for this video.",
            502,
        )
    return TranscriptError(
        "network_error",
        "Could not reach YouTube. Check the connection and try again.",
        502,
    )


def list_transcript_languages(url: str) -> list[dict[str, object]]:
    """Available caption tracks, manual first, de-duplicated by language code.

    The UI only calls this when the learner opens the language picker, so the
    extra YouTube listing never sits on the normal load path.
    """

    video_id = extract_video_id(url)
    if not video_id:
        raise TranscriptError("invalid_url", "That is not a YouTube video link.", 400)

    api = YouTubeTranscriptApi()
    try:
        listing = api.list(video_id)
        tracks = list(listing)
    except Exception as error:  # noqa: BLE001 - converted to a typed error below
        raise _as_transcript_error(error) from error

    seen: set[str] = set()
    items: list[dict[str, object]] = []
    for track in tracks:
        code = str(track.language_code or "").lower()
        if not code or code in seen:
            continue
        seen.add(code)
        items.append(
            {
                "code": code,
                "name": str(track.language or code),
                "generated": bool(getattr(track, "is_generated", False)),
            }
        )
    # Manual tracks are usually the better transcript; offer them first.
    items.sort(key=lambda item: (bool(item["generated"]), str(item["name"]).lower()))
    return items


@dataclass
class TranscriptResult:
    """Captions plus the ADR 0012 provenance bit.

    Iterating still yields the original ``(entries, language)`` pair, so older
    callers and tests keep working while new callers can read ``generated``.
    """

    entries: list[dict[str, Any]]
    language: str
    generated: bool = False

    def __iter__(self) -> Iterator[Any]:  # type: ignore[override]
        yield self.entries
        yield self.language


def fetch_transcript(
    url: str,
    lang: str | None = None,
    *,
    original_language: str | None = None,
) -> TranscriptResult:
    """Fetch captions for ``url`` and report whether YouTube generated them.

    ``lang`` is optional: when omitted the video's own language wins. When it is
    provided (an explicit user preference) a matching track is preferred, then
    the picker falls back to the original instead of failing.

    ``original_language`` is the ``defaultAudioLanguage`` hint. Callers may pass
    it (tests, bulk jobs); otherwise the installed resolver looks it up once.
    """

    video_id = extract_video_id(url)
    if not video_id:
        raise TranscriptError(
            "invalid_url", "That is not a YouTube video link.", 400
        )

    api = YouTubeTranscriptApi()
    try:
        listing = api.list(video_id)
        if original_language is None and lang is None:
            original_language = _resolve_original_language(video_id)
        selected = _select_transcript(listing, lang, original_language)
        fetched = selected.fetch()
    except Exception as error:  # noqa: BLE001 - converted to a typed error below
        raise _as_transcript_error(error) from error

    entries = [
        {
            "start": float(line.start),
            "duration": float(line.duration),
            "text": str(line.text),
        }
        for line in fetched
    ]
    if not entries:
        raise TranscriptError(
            "empty_transcript", "The caption track for this video is empty."
        )

    return TranscriptResult(
        entries,
        selected.language_code or "unknown",
        generated=bool(getattr(selected, "is_generated", False)),
    )
