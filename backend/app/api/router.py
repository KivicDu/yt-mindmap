"""Everything under /api, mounted by ``main.py``."""

from fastapi import APIRouter

from app.api.routes import auth, entity_context, oauth, projects, review, share, youtube_search

api_router = APIRouter()
# Password routes first so /auth/me, /auth/refresh, ... are registered before
# the OAuth router's provider endpoints.
api_router.include_router(auth.router)
api_router.include_router(oauth.router)
api_router.include_router(projects.router)
api_router.include_router(review.router)
api_router.include_router(share.router)
api_router.include_router(youtube_search.router)
api_router.include_router(entity_context.router)
