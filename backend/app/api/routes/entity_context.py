"""ADR 0020: the node drawer's context lookup and its feature probe.

The lookup is public like `/youtube/search`: it reads a public encyclopedia,
never a learner's saved data, and the label comes from the page the caller is
already looking at. The probe exists so the drawer can hide the action instead
of offering a button that would do nothing when the owner disabled the feature.
"""

from fastapi import APIRouter, Depends, Query

from app.core.config import get_settings
from app.schemas.entity_context import EntityContextResponse
from app.services.entity_context import EntityContextService

router = APIRouter()


def get_entity_context_service() -> EntityContextService:
    return EntityContextService()


@router.get("/entities/context", response_model=EntityContextResponse)
async def entity_context(
    q: str = Query(min_length=1, max_length=200),
    lang: str = Query(default="vi", max_length=8),
    service: EntityContextService = Depends(get_entity_context_service),
) -> EntityContextResponse:
    return EntityContextResponse(entity=await service.lookup(q, lang))


@router.get("/features")
async def features() -> dict[str, bool]:
    """Public, non-secret capability flags the shell needs before rendering."""
    return {"entity_context": bool(get_settings().ENTITY_CONTEXT_ENABLED)}
