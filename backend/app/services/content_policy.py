"""ADR 0021: study is open, sharing needs an approved source.

ADR 0019 made one closed list answer two different questions. This module keeps
one verdict but two permissions:

1. a blocklist always wins (video id, channel id, channel name or subtitle
   hash), so a blocked source never reaches captions, cache or AI;
2. *study* is allowed for any public source that is not blocklisted, labelled
   ``unverified`` unless an allowlist entry matches;
3. an allowlist match (video id, channel id, channel name or subtitle hash)
   makes the source ``verified`` and therefore shareable;
4. an uploaded ``.srt``/``.vtt`` file has no video and no provenance, so it is
   accepted as a private text source (``text_source``) unless the subtitle
   scanner or the hash blocklist refuses it. Only a hash the owner added to the
   allowlist counts as verified for sharing;
5. ``CONTENT_STUDY_REQUIRE_ALLOWLIST=true`` (or the deprecated
   ``CONTENT_REQUIRE_ALLOWLIST`` alias) restores ADR 0019's closed door: without
   an allowlist match, study is refused too.

The classifier is a reject signal, never proof. No network call and no database
access happens here; the caller supplies the metadata it already obtained.
"""

from __future__ import annotations

from dataclasses import dataclass

from app.core.config import Settings, get_settings
from app.utils.text import normalize_search_text

LABEL_LECTURE = "lecture"
LABEL_TEXT_SOURCE = "text_source"
LABEL_UNVERIFIED = "unverified"

# Reasons that mean "the owner approved this source", not merely "an allowlist
# exists". `allowlist_not_required` is an opt-out, never an approval.
VERIFIED_REASONS = frozenset(
    {
        "allowlist:video",
        "allowlist:channel_id",
        "allowlist:channel_name",
        "allowlist:subtitle_sha256",
        "allowlist:legacy",
    }
)


@dataclass(frozen=True)
class VideoMetadata:
    """What the gate needs, already collected by the caller."""

    video_id: str
    title: str | None = None
    author_name: str | None = None
    channel_id: str | None = None
    oembed_checked: bool = False
    cue_count: int = 0
    duration_seconds: float = 0.0
    # ADR 0019: a text upload is identified by the digest of its normalised
    # cues, never by the video URL a client may have attached to it.
    subtitle_hash: str | None = None
    # "youtube" | "asr" | "upload". Defaults to the YouTube path.
    source: str = "youtube"


@dataclass(frozen=True)
class Decision:
    allowed: bool
    code: str | None = None
    label: str = LABEL_UNVERIFIED
    reason: str | None = None

    @property
    def verified(self) -> bool:
        """True only when an owner-approved source produced this decision."""

        return bool(self.allowed and self.reason in VERIFIED_REASONS)


def _csv_list(value: str) -> frozenset[str]:
    return frozenset(item.strip().lower() for item in value.split(",") if item.strip())


def _channel_list(value: str) -> frozenset[str]:
    return frozenset(normalize_search_text(item) for item in value.split(",") if item.strip())


def _channel_id_list(value: str) -> frozenset[str]:
    return frozenset(item.strip().upper() for item in value.split(",") if item.strip())


def _hash_list(value: str) -> frozenset[str]:
    return frozenset(item.strip().lower() for item in value.split(",") if item.strip())


def has_allowlist(settings: Settings | None = None) -> bool:
    """True when the owner has explicitly approved at least one source."""

    cfg = settings or get_settings()
    return bool(
        _csv_list(cfg.CONTENT_ALLOW_VIDEO_IDS)
        or _channel_list(cfg.CONTENT_ALLOW_CHANNELS)
        or _channel_id_list(cfg.CONTENT_ALLOW_CHANNEL_IDS)
        or _hash_list(cfg.CONTENT_ALLOW_SUBTITLE_SHA256)
    )


def has_source_allowlist(settings: Settings | None = None) -> bool:
    """True when an allowlist entry can match a YouTube result.

    A subtitle digest can never match a search result, so a hash-only allowlist
    must not let search spend Data API quota on results it would then drop.
    """

    cfg = settings or get_settings()
    return bool(
        _csv_list(cfg.CONTENT_ALLOW_VIDEO_IDS)
        or _channel_list(cfg.CONTENT_ALLOW_CHANNELS)
        or _channel_id_list(cfg.CONTENT_ALLOW_CHANNEL_IDS)
    )


def evaluate(
    meta: VideoMetadata,
    settings: Settings | None = None,
) -> Decision:
    """Return the allow/deny decision for one source.

    Called before captions are fetched (metadata only) and again before a
    session is created (full metadata). It is deterministic, so both calls
    agree.
    """

    cfg = settings or get_settings()
    if cfg.CONTENT_POLICY == "off":
        return Decision(True, label=LABEL_UNVERIFIED, reason="policy_off")

    video_id = meta.video_id.strip().lower()
    channel = normalize_search_text(meta.author_name or "")
    channel_id = (meta.channel_id or "").strip().upper()
    subtitle_hash = (meta.subtitle_hash or "").strip().lower()
    is_upload = meta.source == "upload"

    blocked_ids = _csv_list(cfg.CONTENT_BLOCK_VIDEO_IDS)
    blocked_channels = _channel_list(cfg.CONTENT_BLOCK_CHANNELS)
    blocked_channel_ids = _channel_id_list(cfg.CONTENT_BLOCK_CHANNEL_IDS)
    blocked_hashes = _hash_list(cfg.CONTENT_BLOCK_SUBTITLE_SHA256)
    if (
        (video_id and video_id in blocked_ids)
        or (channel and channel in blocked_channels)
        or (channel_id and channel_id in blocked_channel_ids)
        or (subtitle_hash and subtitle_hash in blocked_hashes)
    ):
        return Decision(False, "video_blocked", LABEL_UNVERIFIED, "blocklisted")

    allow_ids = _csv_list(cfg.CONTENT_ALLOW_VIDEO_IDS)
    allow_channels = _channel_list(cfg.CONTENT_ALLOW_CHANNELS)
    allow_channel_ids = _channel_id_list(cfg.CONTENT_ALLOW_CHANNEL_IDS)
    allow_hashes = _hash_list(cfg.CONTENT_ALLOW_SUBTITLE_SHA256)
    allowlist = bool(allow_ids or allow_channels or allow_channel_ids or allow_hashes)

    if is_upload:
        # A subtitle file cannot prove which video it came from, so the video id
        # is irrelevant here. The file is private by default; only an approved
        # digest makes it shareable.
        if subtitle_hash and subtitle_hash in allow_hashes:
            return Decision(
                True, label=LABEL_TEXT_SOURCE, reason="allowlist:subtitle_sha256"
            )
        return Decision(
            True, label=LABEL_TEXT_SOURCE, reason="upload_unverified"
        )

    if allowlist:
        if video_id and video_id in allow_ids:
            return Decision(True, label=LABEL_LECTURE, reason="allowlist:video")
        if channel_id and channel_id in allow_channel_ids:
            return Decision(True, label=LABEL_LECTURE, reason="allowlist:channel_id")
        if channel and channel in allow_channels:
            # Legacy fallback: channel names can be renamed, so a video id or a
            # channel id is preferred.
            return Decision(True, label=LABEL_LECTURE, reason="allowlist:channel_name")
        if cfg.study_requires_allowlist:
            return Decision(
                False,
                "content_not_lecture",
                LABEL_UNVERIFIED,
                "outside_allowlist"
                if (meta.oembed_checked or channel_id)
                else "allowlist_metadata_unavailable",
            )
        # ADR 0021: an allowlist is a publishing list. A source outside it can
        # still be studied, but it is not approved and cannot be shared.
        return Decision(True, label=LABEL_UNVERIFIED, reason="study_open")

    if cfg.study_requires_allowlist:
        # Closed mode: an empty allowlist is a configuration mistake. Refusing
        # is the honest answer when the owner asked for a curated corpus.
        return Decision(
            False,
            "allowlist_not_configured",
            LABEL_UNVERIFIED,
            "allowlist_not_configured",
        )

    # Open study. The source is usable but never called a lecture, so it cannot
    # be shared or presented as verified.
    return Decision(True, label=LABEL_UNVERIFIED, reason="allowlist_not_required")
