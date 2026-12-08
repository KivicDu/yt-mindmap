"""ADR 0020: a node's context comes from Wikipedia or it does not appear.

One request, one exact title. There is deliberately no search fallback: a
fuzzy result would happily answer *Huế* with the English word *hue*, and a
study tool that silently substitutes the wrong entity is worse than one that
stays quiet. Accents are significant here, unlike search (ADR 0016).

The response is cached per language and label, the bot is bounded by a daily
upstream counter, and every failure collapses to "no card" rather than an
error box. Nothing is persisted; there is no table and no migration.
"""

from __future__ import annotations

import asyncio
import logging
import re
import time
import unicodedata
from collections import OrderedDict
from typing import Any
from urllib.parse import urlsplit

import httpx

from app.core.config import Settings, get_settings
from app.schemas.entity_context import EntityContext
from app.services.rate_limit import entity_context_quota

API_URL = "https://{lang}.wikipedia.org/w/api.php"
LICENSE = "CC BY-SA 4.0"
MIN_EXTRACT_CHARS = 40
MAX_EXTRACT_DESCRIPTION_CHARS = 240
MAX_CACHE_ENTRIES = 500
MAX_WORDS = 8
QID_RE = re.compile(r"^Q[0-9]+$")
_WRAPPING = "\"'“”‘’«»()[]"
_TRAILING = ".,;:!?…"

logger = logging.getLogger(__name__)

_CACHE: OrderedDict[str, tuple[float, EntityContext | None]] = OrderedDict()
# Identical clicks share one upstream fetch so a double-tap cannot spend two
# daily units or race two cache writes.
_FETCH_LOCK = asyncio.Lock()
_MISS = object()


class _UpstreamError(RuntimeError):
    """The wiki answered something the card cannot honestly use."""


def reset_context_cache() -> None:
    """Drop every cached card (tests and operator use)."""
    _CACHE.clear()


def normalize_label(value: Any) -> str | None:
    """NFC, single-spaced, unwrapped and without trailing punctuation.

    Unlike ``normalize_search_text`` this keeps diacritics: ``Huế`` and ``hue``
    are different identities and must not collapse into one.
    """
    if not isinstance(value, str):
        return None
    label = unicodedata.normalize("NFC", value)
    label = " ".join(label.split())
    label = label.strip(_WRAPPING + " ")
    label = label.rstrip(_TRAILING + " ")
    label = " ".join(label.split())
    return label or None


def candidate_label(value: Any, *, max_chars: int) -> str | None:
    """The cheap shape test the drawer uses, enforced again on the server."""
    label = normalize_label(value)
    if label is None:
        return None
    if len(label) < 2 or len(label) > max_chars:
        return None
    if len(label.split()) > MAX_WORDS:
        return None
    if not any(char.isalpha() for char in label):
        return None
    return label


def _fold(value: str) -> str:
    return unicodedata.normalize("NFC", " ".join(value.split())).casefold()


def titles_match(label: str, page_title: str, redirects: Any) -> bool:
    """The label must be the article's title or one of its redirect sources."""
    target = _fold(label)
    if _fold(page_title) == target:
        return True
    if not isinstance(redirects, list):
        return False
    return any(
        isinstance(entry, dict) and _fold(str(entry.get("from", ""))) == target
        for entry in redirects
    )


def clean_extract(value: str, limit: int) -> str:
    """Collapse whitespace, then cut on a sentence boundary at or under limit."""
    collapsed = " ".join(value.split())
    if len(collapsed) <= limit:
        return collapsed
    head = collapsed[: limit + 1]
    cut = max(head.rfind(". "), head.rfind("! "), head.rfind("? "))
    if cut >= MIN_EXTRACT_CHARS:
        return head[: cut + 1]
    # No sentence end in range: keep whole words and make the cut visible.
    hard = collapsed[: max(1, limit - 1)].rstrip()
    if " " in hard:
        hard = hard[: hard.rfind(" ")].rstrip()
    return f"{hard}…"


def clean_description(value: Any) -> str | None:
    if not isinstance(value, str):
        return None
    text = " ".join(value.split())
    if not text:
        return None
    return text[:MAX_EXTRACT_DESCRIPTION_CHARS].rstrip()


def safe_url(value: Any, lang: str) -> str | None:
    """Only link back to the same wiki we asked; never to a payload host."""
    if not isinstance(value, str):
        return None
    try:
        parts = urlsplit(value)
    except ValueError:
        return None
    if parts.scheme != "https" or parts.hostname != f"{lang}.wikipedia.org":
        return None
    return value


def parse_page(
    payload: Any,
    *,
    label: str,
    lang: str,
    max_extract_chars: int,
) -> EntityContext | None:
    """Turn one action-API answer into a card, or ``None`` for every reject."""
    if not isinstance(payload, dict):
        return None
    query = payload.get("query")
    if not isinstance(query, dict):
        return None
    pages = query.get("pages")
    if not isinstance(pages, list) or len(pages) != 1:
        return None
    page = pages[0]
    if not isinstance(page, dict):
        return None
    # `missing` and `invalid` are flags; never trust an empty page object.
    if page.get("missing") or page.get("invalid"):
        return None
    if page.get("ns") != 0:
        return None
    props = page.get("pageprops")
    # Disambiguation is a dead end, not an entity. The flag is present even
    # when its value is an empty string.
    if isinstance(props, dict) and "disambiguation" in props:
        return None
    title = page.get("title")
    if not isinstance(title, str):
        return None
    if not titles_match(label, title, query.get("redirects")):
        return None
    raw_extract = page.get("extract")
    if not isinstance(raw_extract, str):
        return None
    collapsed = " ".join(raw_extract.split())
    if len(collapsed) < MIN_EXTRACT_CHARS:
        return None
    url = safe_url(page.get("fullurl") or page.get("canonicalurl"), lang)
    if url is None:
        return None
    qid = props.get("wikibase_item") if isinstance(props, dict) else None
    if not isinstance(qid, str) or not QID_RE.fullmatch(qid):
        qid = None
    return EntityContext(
        title=title,
        description=clean_description(page.get("description")),
        extract=clean_extract(collapsed, max_extract_chars),
        url=url,
        lang=lang,
        qid=qid,
        license=LICENSE,
    )


def _cache_get(key: str) -> Any:
    entry = _CACHE.get(key)
    if entry is None:
        return _MISS
    expires_at, value = entry
    if time.monotonic() >= expires_at:
        _CACHE.pop(key, None)
        return _MISS
    _CACHE.move_to_end(key)
    return value


def _cache_set(key: str, value: EntityContext | None, ttl: int) -> None:
    if ttl <= 0:
        return
    _CACHE[key] = (time.monotonic() + ttl, value)
    _CACHE.move_to_end(key)
    while len(_CACHE) > MAX_CACHE_ENTRIES:
        _CACHE.popitem(last=False)


def _languages(settings: Settings) -> set[str]:
    return {
        part.strip().lower()
        for part in (settings.ENTITY_CONTEXT_LANGS or "").split(",")
        if part.strip()
    }


class EntityContextService:
    """The wiki proxy. ``client`` is injectable so tests never open a socket."""

    def __init__(self, settings: Settings | None = None, client: Any = None) -> None:
        self._settings = settings or get_settings()
        self._client = client

    async def lookup(self, label: Any, lang: str) -> EntityContext | None:
        settings = self._settings
        if not settings.ENTITY_CONTEXT_ENABLED:
            return None
        language = (lang or "").strip().lower()
        if language not in _languages(settings):
            return None
        candidate = candidate_label(
            label, max_chars=int(settings.ENTITY_CONTEXT_MAX_LABEL_CHARS)
        )
        if candidate is None:
            return None

        key = f"{language}|{_fold(candidate)}"
        cached = _cache_get(key)
        if cached is not _MISS:
            return cached

        async with _FETCH_LOCK:
            cached = _cache_get(key)
            if cached is not _MISS:
                return cached
            allowed, _ = entity_context_quota.consume(
                "entity_context:global", int(settings.ENTITY_CONTEXT_DAILY_FETCH_LIMIT)
            )
            if not allowed:
                return None
            try:
                entity = await self._fetch(candidate, language)
            except Exception as error:  # noqa: BLE001 - any transport failure is "no card"
                # Type only: httpx messages would carry the label in the URL.
                logger.info("entity_context upstream failed: %s", type(error).__name__)
                return None
            ttl = (
                settings.ENTITY_CONTEXT_CACHE_TTL_SECONDS
                if entity is not None
                else settings.ENTITY_CONTEXT_NEGATIVE_TTL_SECONDS
            )
            _cache_set(key, entity, int(ttl))
            return entity

    async def _fetch(self, label: str, lang: str) -> EntityContext | None:
        params = {
            "action": "query",
            "format": "json",
            "formatversion": "2",
            "titles": label,
            "redirects": "1",
            "prop": "extracts|description|pageprops|info",
            "inprop": "url",
            "exintro": "1",
            "explaintext": "1",
        }
        headers = {
            "User-Agent": self._settings.ENTITY_CONTEXT_USER_AGENT,
            "Accept": "application/json",
        }
        url = API_URL.format(lang=lang)
        if self._client is not None:
            response = await self._client.get(url, params=params, headers=headers)
        else:
            async with httpx.AsyncClient(
                timeout=float(self._settings.ENTITY_CONTEXT_TIMEOUT_SECONDS)
            ) as client:
                response = await client.get(url, params=params, headers=headers)
        if response.status_code != 200:
            # Status only; the URL query contains the learner's label.
            logger.info("entity_context upstream status %s", response.status_code)
            raise _UpstreamError("upstream status")
        return parse_page(
            response.json(),
            label=label,
            lang=lang,
            max_extract_chars=int(self._settings.ENTITY_CONTEXT_MAX_EXTRACT_CHARS),
        )
