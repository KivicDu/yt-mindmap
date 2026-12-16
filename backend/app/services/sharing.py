"""Sharing rules: link capabilities, per-email membership and access checks.

The project owner is never stored in ``project_members``. A project can be in
one of three states:

* ``private``  — the owner only; no slug is kept.
* ``unlisted`` — anyone with the slug gets ``link_role``.
* ``invited``  — only addresses in ``project_members`` get their member role.

Editing always needs a signed-in user; an anonymous caller can only read a
public link. That keeps the "xem bằng link, sửa thì phải đăng nhập" rule close
to the data instead of relying on the UI.
"""

import re
import secrets
from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.project import Project
from app.models.project_member import ProjectMember
from app.models.user import User
from app.services import content_policy

SLUG_PREFIX = "YTMM-"
# A slug is a bearer capability. 8 chars from a 36-char alphabet is only ~41
# bits, so new links use 24 random bytes (192 bits) from ``token_urlsafe``.
SLUG_RANDOM_BYTES = 24
SLUG_MAX_LENGTH = 64
# Legacy 8-character slugs stay readable; the server never accepts an unbounded
# string from a URL as a database lookup key.
SLUG_BODY_RE = re.compile(r"[A-Za-z0-9_-]{8,59}\Z")

ROLE_OWNER = "owner"
ROLE_EDITOR = "editor"
ROLE_VIEWER = "viewer"
EDITOR_ROLES = {ROLE_OWNER, ROLE_EDITOR}


def normalize_email(email: str) -> str:
    return email.strip().lower()


def can_edit(role: str | None) -> bool:
    return role in EDITOR_ROLES


def shareable(project: Project) -> bool:
    """Layer-3 rule: a public link needs a confirmed lecture when enforced.

    A project saved from an uploaded subtitle file, or before this policy
    existed, has no proof of provenance. Turning sharing off is always allowed,
    so an owner can revoke an old link even when the row is not shareable.
    """
    if not get_settings().CONTENT_SHARE_REQUIRE_VERIFIED:
        return True
    return bool(project.content_verified)


def share_block_reason(project: Project) -> str | None:
    """Why a public link is disabled, in a form the UI can explain."""
    if shareable(project):
        return None
    if not project.video_id or project.transcript_source == "upload":
        return "upload_unverified"
    return "not_allowlisted"


def _new_slug() -> str:
    return f"{SLUG_PREFIX}{secrets.token_urlsafe(SLUG_RANDOM_BYTES)}"


def is_valid_slug(slug: str | None) -> bool:
    """Reject malformed or oversized capabilities before any database work."""
    if not slug or len(slug) > SLUG_MAX_LENGTH or not slug.startswith(SLUG_PREFIX):
        return False
    return SLUG_BODY_RE.fullmatch(slug[len(SLUG_PREFIX) :]) is not None


def unique_slug(db: Session) -> str:
    for _ in range(8):
        slug = _new_slug()
        if db.scalar(select(Project.id).where(Project.share_slug == slug)) is None:
            return slug
    # This is practically unreachable (36^8 values); fail loudly if it happens.
    raise RuntimeError("could_not_allocate_share_slug")


def get_by_slug(db: Session, slug: str) -> Project | None:
    return db.scalar(
        select(Project).where(
            Project.share_slug == slug, Project.deleted_at.is_(None)
        )
    )


def member_for(db: Session, project_id: str, email: str | None) -> ProjectMember | None:
    if not email:
        return None
    return db.scalar(
        select(ProjectMember).where(
            ProjectMember.project_id == project_id,
            ProjectMember.email == normalize_email(email),
        )
    )


def role_for(db: Session, project: Project, user: User | None) -> str | None:
    """The caller's effective role, or None when the project is not visible.

    ``private`` means "owner and invited people", not "owner only": an explicit
    email invitation must keep working even while no public link exists (P1-9).
    """
    if project.deleted_at is not None:
        return None
    if user is not None and project.user_id == user.id:
        return ROLE_OWNER
    if user is not None:
        member = member_for(db, project.id, user.email)
        if member is not None:
            return member.role
    if project.visibility == "private":
        return None
    if project.visibility == "unlisted" and project.share_slug:
        return project.link_role
    return None


def role_for_anonymous(project: Project) -> str | None:
    """What a visitor without an account gets from a public link."""
    if project.deleted_at is not None:
        return None
    if project.visibility == "unlisted" and project.share_slug:
        return project.link_role
    return None


def member_payload(db: Session, member: ProjectMember) -> dict[str, Any]:
    registered = db.scalar(select(User.id).where(User.email == member.email))
    return {
        "id": member.id,
        "email": member.email,
        "role": member.role,
        "registered": registered is not None,
        "created_at": member.created_at.isoformat() if member.created_at else None,
    }


def list_members(db: Session, project_id: str) -> list[ProjectMember]:
    return list(
        db.scalars(
            select(ProjectMember)
            .where(ProjectMember.project_id == project_id)
            .order_by(ProjectMember.created_at.asc())
        )
    )


def share_settings(db: Session, project: Project) -> dict[str, Any]:
    members = list_members(db, project.id)
    enabled = project.visibility != "private" and project.share_slug is not None

    # What the link grants when access is "anyone"; invite-only links ignore it
    # because each member carries a role of their own.
    access = "invited" if project.visibility == "invited" else "anyone"

    return {
        "enabled": enabled,
        "access": access,
        "role": project.link_role,
        "slug": project.share_slug,
        "visibility": project.visibility,
        "content_verified": bool(project.content_verified),
        "shareable": shareable(project),
        "reason": share_block_reason(project),
        "allowlist_configured": content_policy.has_allowlist(),
        "members": [member_payload(db, member) for member in members],
    }


def update_share(
    db: Session,
    project: Project,
    *,
    enabled: bool,
    access: str,
    role: str,
) -> Project:
    if not enabled:
        project.visibility = "private"
        project.share_slug = None
        db.commit()
        db.refresh(project)
        return project

    if not shareable(project):
        raise ValueError("content_not_verified")

    if project.share_slug is None:
        project.share_slug = unique_slug(db)
    project.visibility = "invited" if access == "invited" else "unlisted"
    project.link_role = role
    db.commit()
    db.refresh(project)
    return project


def rotate_slug(db: Session, project: Project, role: str | None = None) -> Project:
    if not shareable(project):
        raise ValueError("content_not_verified")
    if project.visibility == "private":
        project.visibility = "unlisted"
    project.share_slug = unique_slug(db)
    if role is not None:
        project.link_role = role
    db.commit()
    db.refresh(project)
    return project


def add_member(
    db: Session, project: Project, email: str, role: str
) -> ProjectMember:
    email = normalize_email(email)
    owner = db.get(User, project.user_id)
    if owner is not None and owner.email == email:
        raise ValueError("cannot_invite_owner")

    member = member_for(db, project.id, email)
    if member is None:
        member = ProjectMember(project_id=project.id, email=email, role=role)
        db.add(member)
    else:
        member.role = role
    db.commit()
    db.refresh(member)
    return member


def update_member(db: Session, member: ProjectMember, role: str) -> ProjectMember:
    member.role = role
    db.commit()
    db.refresh(member)
    return member


def remove_member(db: Session, member: ProjectMember) -> None:
    db.delete(member)
    db.commit()


def list_shared(
    db: Session,
    user: User,
    *,
    query: str | None = None,
    sort: str = "updated",
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[tuple[Project, str, str]], int]:
    """Projects where ``user.email`` is a member, newest first."""
    conditions = [
        ProjectMember.email == normalize_email(user.email),
        Project.deleted_at.is_(None),
    ]
    if query:
        pattern = f"%{query.strip()}%"
        conditions.append(
            or_(Project.title.ilike(pattern), Project.video_id.ilike(pattern))
        )

    order = {
        "updated": Project.updated_at.desc(),
        "created": Project.created_at.desc(),
        "title": func.lower(Project.title).asc(),
    }.get(sort, Project.updated_at.desc())

    total = db.scalar(
        select(func.count(Project.id))
        .join(ProjectMember, ProjectMember.project_id == Project.id)
        .where(*conditions)
    ) or 0
    rows = db.execute(
        select(Project, ProjectMember.role, User.display_name)
        .join(ProjectMember, ProjectMember.project_id == Project.id)
        .join(User, User.id == Project.user_id)
        .where(*conditions)
        .order_by(order, Project.id.asc())
        .offset(offset)
        .limit(limit)
    ).all()
    return [(project, role, owner_name) for project, role, owner_name in rows], int(total)


def count_shared_with_me(db: Session, user: User) -> int:
    return int(
        db.scalar(
            select(func.count(Project.id))
            .join(ProjectMember, ProjectMember.project_id == Project.id)
            .where(
                ProjectMember.email == normalize_email(user.email),
                Project.deleted_at.is_(None),
            )
        )
        or 0
    )
