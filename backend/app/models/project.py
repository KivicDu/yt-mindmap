"""A saved mind map belongs to exactly one account and one video.

The whole map lives in the row (nodes + transcript + AI summary) so reopening
a project needs no YouTube round-trip: captions, node notes and pins are all
restored from the database. That is also what makes notes private per user —
the shared video cache is only used for anonymous sessions.
"""

from datetime import datetime
from uuid import uuid4

from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, String, Text, false
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin


class Project(Base, TimestampMixin):
    __tablename__ = "projects"

    id: Mapped[str] = mapped_column(
        String(36), primary_key=True, default=lambda: str(uuid4())
    )
    user_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )

    # Nullable because a map can be built from an uploaded .srt/.vtt file.
    video_id: Mapped[str | None] = mapped_column(String(11), index=True, nullable=True)
    title: Mapped[str] = mapped_column(String(200), nullable=False)

    nodes: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    transcript: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    transcript_language: Mapped[str | None] = mapped_column(String(20), nullable=True)
    # The language the learner wants to study in, independent of the caption
    # track. NULL means "follow the transcript language" (legacy behaviour).
    output_language: Mapped[str | None] = mapped_column(String(20), nullable=True)
    # ADR 0012: where the current cues came from. Old rows read as YouTube
    # captions; only the audio fallback writes "asr", so the UI can be honest.
    transcript_source: Mapped[str] = mapped_column(
        String(20), default="youtube_auto", server_default="youtube_auto", nullable=False
    )
    summary_so_far: Mapped[str] = mapped_column(Text, default="", nullable=False)
    consumed_until: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)

    # Autosave writes a draft; an explicit "save" promotes it to a project.
    is_draft: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    # How the map is drawn. `map_layout` picks the renderer (a left-to-right
    # tree, or a radial family) and `map_palette` picks the branch colours.
    # Both are validated against a small allowlist so a bad row can never make
    # the workspace render something unknown; the defaults keep old rows valid.
    map_layout: Mapped[str] = mapped_column(
        String(20), default="tree", server_default="tree", nullable=False
    )
    map_palette: Mapped[str] = mapped_column(
        String(20), default="paper", server_default="paper", nullable=False
    )

    # Layer-3 share policy: only a source the owner approved (or an approved
    # subtitle digest) may get a public link. Defaults to false, so old rows and
    # uploaded subtitle files start closed rather than leaking by default.
    content_verified: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=false(), nullable=False
    )

    # ADR 0019: what the gate saw when it approved the source. Reopening a
    # project re-runs the gate, so these fields must survive a save: without
    # them a channel-id allowlist entry could not be checked again.
    video_author: Mapped[str | None] = mapped_column(String(200), nullable=True)
    video_channel_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    # SHA-256 of the normalised cue text; never the file bytes.
    subtitle_sha256: Mapped[str | None] = mapped_column(String(64), nullable=True)

    # Free-form labels ("math", "ai", "ôn thi") used to group projects.
    # A JSON list keeps tags cheap to read with the row; the list endpoint
    # filters with a portable text match instead of a second join table.
    tags: Mapped[list] = mapped_column(JSON, default=list, nullable=False)

    # Soft delete: the row is hidden from every normal query and only the
    # trash view can see it. Purging removes it for real.
    deleted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), index=True, nullable=True
    )

    # Opt-in review reminder (ADR 0014). NULL means off — a learner who never
    # toggles "Nhắc tôi ôn lại" sees no new dashboard UI at all.
    next_review_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), index=True, nullable=True
    )

    # Accent-stripped text of the title, nodes, summary and transcript. Search
    # reads this single column instead of walking every JSON blob on each query.
    search_text: Mapped[str] = mapped_column(Text, default="", nullable=False)

    # Sharing: private (owner only), unlisted (anyone with the link) or
    # invited (only addresses in ProjectMember). The slug is the capability;
    # turning sharing off clears it so an old link can never be reused.
    visibility: Mapped[str] = mapped_column(
        String(20), default="private", nullable=False
    )
    share_slug: Mapped[str | None] = mapped_column(
        String(64), unique=True, index=True, nullable=True
    )
    # Role granted by the link itself; invited members carry their own role.
    link_role: Mapped[str] = mapped_column(
        String(20), default="viewer", nullable=False
    )

    last_opened_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
