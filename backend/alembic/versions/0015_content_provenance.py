"""Store the provenance the allowlist gate used (ADR 0019).

Reopening a saved project is a fresh gate pass. To re-check a channel-id
allowlist entry the row must remember which channel the video belonged to, and
an approved subtitle digest must survive a save so it can be compared again.

All three columns are nullable: existing rows simply have no provenance, which
the reopen path treats as a legacy row rather than deleting the map.

Revision ID: 0015_content_provenance
Revises: 0014_output_language
Create Date: 2026-12-07
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0015_content_provenance"
down_revision: str | None = "0014_output_language"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("projects") as batch_op:
        batch_op.add_column(sa.Column("video_author", sa.String(length=200), nullable=True))
        batch_op.add_column(sa.Column("video_channel_id", sa.String(length=32), nullable=True))
        batch_op.add_column(sa.Column("subtitle_sha256", sa.String(length=64), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("projects") as batch_op:
        batch_op.drop_column("subtitle_sha256")
        batch_op.drop_column("video_channel_id")
        batch_op.drop_column("video_author")
