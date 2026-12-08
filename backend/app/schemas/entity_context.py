"""ADR 0020: the sourced context card returned to the node drawer.

Every field is copied from the encyclopedia response. ``qid`` is the stable
Wikidata identity used as a cache key and by tests; the UI never renders it.
"""

from __future__ import annotations

from pydantic import BaseModel


class EntityContext(BaseModel):
    title: str
    description: str | None = None
    extract: str
    url: str
    lang: str
    qid: str | None = None
    license: str = "CC BY-SA 4.0"


class EntityContextResponse(BaseModel):
    entity: EntityContext | None = None
