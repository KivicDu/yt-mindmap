"""Application settings for the API, auth and database layers.

Everything is read from the environment (``backend/.env`` in development) so the
same code runs locally and on a server. The defaults are safe for a laptop but
must be overridden in production -- ``JWT_SECRET_KEY`` especially.
"""

from functools import lru_cache
from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

from pydantic import SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

ENV_FILE = Path(__file__).resolve().parents[2] / ".env"

# Kept for local development and tests only. `APP_ENV=staging|production`
# refuses to boot with this value: a publicly known signing key makes every JWT
# forgeable.
DEFAULT_JWT_SECRET_KEY = "dev-only-secret-change-me-in-production"
MIN_PRODUCTION_SECRET_LENGTH = 32
# A different 32-character `dev-*` string is still a public signing key: the
# compose fallback was one of those and slipped past a plain length/equality
# check. Reject the whole family, not just the one default we know about.
INSECURE_SECRET_PREFIXES = ("dev-", "test-", "example-")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=ENV_FILE,
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    # App
    APP_ENV: Literal["development", "test", "staging", "production"] = "development"
    APP_NAME: str = "YouTube Mind Map API"
    APP_VERSION: str = "0.3.0"
    FRONTEND_URL: str = "http://localhost:5173"

    # Database (PostgreSQL via psycopg 3)
    DATABASE_URL: str = "postgresql+psycopg://ytmindmap:ytmindmap@localhost:5432/ytmindmap"
    DATABASE_ECHO: bool = False

    # Auth
    JWT_SECRET_KEY: str = DEFAULT_JWT_SECRET_KEY
    JWT_ALGORITHM: str = "HS256"
    # Issuer/audience stop a token minted for another service (or a leaked
    # staging token) from being accepted here even if the signing key matches.
    JWT_ISSUER: str = "yt-mindmap"
    JWT_AUDIENCE: str = "yt-mindmap-web"
    ACCESS_TOKEN_TTL_MINUTES: int = 15
    REFRESH_TOKEN_TTL_DAYS: int = 14

    # Email delivery. "log" writes messages to the server log (development);
    # "smtp" sends through the SMTP server below. Mailpit on 127.0.0.1:1025 is
    # enough for local end-to-end testing; production needs real credentials.
    EMAIL_BACKEND: Literal["log", "smtp"] = "log"
    SMTP_HOST: str | None = None
    SMTP_PORT: int = 587
    SMTP_USERNAME: str | None = None
    SMTP_PASSWORD: str | None = None
    SMTP_FROM: str = "yt-mindmap <no-reply@ytmindmap.local>"
    SMTP_STARTTLS: bool = True
    SMTP_SSL: bool = False
    SMTP_TIMEOUT_SECONDS: float = 10.0

    # Set this to true locally to also return account links from the API so the
    # UI can offer a one-click shortcut. Never enable it on a public server:
    # it bypasses the inbox and would leak password-reset links.
    DEBUG_EMAIL_LINKS: bool = False

    # Refresh cookie
    REFRESH_COOKIE_NAME: str = "ytmm_refresh_token"
    SESSION_HINT_COOKIE_NAME: str = "ytmm_session"
    COOKIE_SECURE: bool = False  # must be True behind HTTPS in production
    COOKIE_SAMESITE: str = "lax"  # "lax" locally, "none" + secure when cross-site
    COOKIE_DOMAIN: str | None = None
    # Browser origins allowed to rotate the refresh cookie. Defaults to the SPA
    # and the API host; add more only when the SPA is served elsewhere.
    REFRESH_ALLOWED_ORIGINS: str = ""

    # OAuth. Leave the client id/secret empty to keep the buttons disabled; the
    # routes then send the browser back to /login with an explanatory error.
    GOOGLE_CLIENT_ID: str = ""
    GOOGLE_CLIENT_SECRET: str = ""
    GITHUB_CLIENT_ID: str = ""
    GITHUB_CLIENT_SECRET: str = ""
    # Public URL of this API. The provider callback must be registered as
    # "<OAUTH_CALLBACK_BASE>/api/auth/<provider>/callback".
    OAUTH_CALLBACK_BASE: str = "http://localhost:8001"
    OAUTH_STATE_COOKIE_NAME: str = "ytmm_oauth_state"
    OAUTH_STATE_TTL_SECONDS: int = 600

    # Abuse protection. The limiter lives in memory, so it matches the current
    # single-worker deployment; move the counters to Redis before scaling out.
    RATE_LIMIT_ENABLED: bool = True
    RATE_LIMIT_AUTH_PER_MINUTE: int = 30
    RATE_LIMIT_AI_PER_MINUTE: int = 240
    # Outbound YouTube calls, share lookups and SSE connections are GETs, so
    # the POST-only limits do not touch them.
    RATE_LIMIT_GET_PER_MINUTE: int = 120
    AI_DAILY_QUOTA_PER_USER: int = 5000
    AI_DAILY_QUOTA_ANONYMOUS: int = 1000

    # ADR 0017: every generated node must be grounded in a transcript cue before
    # it reaches the learner. The model pass only repairs nodes the deterministic
    # check could not ground; it is charged as a second AI call on /update-map.
    MAP_GROUNDING_ENABLED: bool = True
    MAP_VERIFY_MODEL_ENABLED: bool = True

    # ADR 0016: YouTube search needs a server-side Data API key. Both the flag
    # and the key are required, so an instance with no key keeps the old
    # paste-a-link flow instead of making surprise billable calls.
    YOUTUBE_SEARCH_ENABLED: bool = False
    YOUTUBE_DATA_API_KEY: SecretStr | None = None
    YOUTUBE_SEARCH_MAX_RESULTS: int = 8
    # Study search is for lectures, not clips. Anything shorter than four
    # minutes (and every #shorts upload) is dropped; four minutes also covers
    # Shorts' current three-minute ceiling. Set 0 to see every result again.
    YOUTUBE_SEARCH_MIN_DURATION_SECONDS: int = 4 * 60
    YOUTUBE_SEARCH_CACHE_TTL_SECONDS: int = 600
    # search.list costs 100 units and videos.list 1; leave headroom under the
    # default 10.000 units/day. This is a process-wide cap, not a per-user one.
    YOUTUBE_SEARCH_DAILY_UNITS: int = 4000

    # Only enable behind a reverse proxy that overwrites X-Forwarded-For;
    # otherwise a client could spoof the header and dodge IP limits.
    TRUST_PROXY_HEADERS: bool = False

    # Layer-1 content gate. `enforce` refuses any source the owner has not
    # approved; `off` keeps the legacy "any video with captions" behaviour.
    # Allow/block lists are comma-separated channel names, channel ids (UC…),
    # 11-char video ids or SHA-256 subtitle digests.
    CONTENT_POLICY: Literal["off", "enforce"] = "enforce"
    # ADR 0021: study and sharing are separate permissions. The allowlist is a
    # publishing list, not a door to the workspace. Open study is the default;
    # setting CONTENT_STUDY_REQUIRE_ALLOWLIST=true restores ADR 0019's closed
    # door for owner-only or air-gapped deployments.
    CONTENT_STUDY_REQUIRE_ALLOWLIST: bool | None = None
    # Deprecated ADR 0019 alias, read for one release so an existing deployment
    # that set it explicitly keeps its behaviour. The new variable wins when
    # both are present.
    CONTENT_REQUIRE_ALLOWLIST: bool | None = None
    CONTENT_ALLOW_CHANNELS: str = ""
    CONTENT_ALLOW_CHANNEL_IDS: str = ""
    CONTENT_ALLOW_VIDEO_IDS: str = ""
    # A subtitle file has no video to check, so the owner approves its digest
    # instead. Digests are SHA-256 of the normalised cue text, never the bytes.
    CONTENT_ALLOW_SUBTITLE_SHA256: str = ""
    CONTENT_BLOCK_CHANNELS: str = ""
    CONTENT_BLOCK_CHANNEL_IDS: str = ""
    CONTENT_BLOCK_VIDEO_IDS: str = ""
    CONTENT_BLOCK_SUBTITLE_SHA256: str = ""
    # Deterministic text scan for uploaded subtitles (no provider, no frames).
    CONTENT_SUBTITLE_SCAN_ENABLED: bool = True

    # Layer-2 classifier. One small AI call on the first cues of a new video;
    # results are cached per video, so a replay costs nothing. `off` skips the
    # call entirely (useful for offline demos and for keeping quota predictable).
    CONTENT_CLASSIFIER_ENABLED: bool = True
    CONTENT_CLASSIFIER_CUES: int = 30

    # Optional visual signal for the classifier. Off by default: it changes no
    # production behaviour until explicitly enabled. When on, a few small
    # public JPEGs (thumbnail + spread-out frames + storyboard) are attached to
    # the same classifier call, so sensitive imagery can be caught even when
    # the title and captions look harmless.
    CONTENT_VISUAL_CHECK_ENABLED: bool = False
    CONTENT_VISUAL_MAX_IMAGES: int = 6
    CONTENT_VISUAL_FETCH_TIMEOUT: float = 5.0
    CONTENT_VISUAL_MAX_BYTES: int = 1_500_000

    # Layer-3 share policy (ADR 0021): a public link is only allowed for a
    # project whose source matched an owner-approved allowlist entry. Default
    # on; set false only deliberately (e.g. migrating rows that predate
    # provenance). The Share dialog explains how to add an approved source.
    CONTENT_SHARE_REQUIRE_VERIFIED: bool = True

    # ADR 0020: node context is enabled by default, but a term is only sent to
    # Wikipedia after the learner explicitly submits a lookup.
    ENTITY_CONTEXT_ENABLED: bool = True
    ENTITY_CONTEXT_LANGS: str = "vi,en"
    ENTITY_CONTEXT_TIMEOUT_SECONDS: float = 4.0
    ENTITY_CONTEXT_CACHE_TTL_SECONDS: int = 86_400
    ENTITY_CONTEXT_NEGATIVE_TTL_SECONDS: int = 3_600
    # Per client IP, on top of the daily upstream-fetch cap. Wikimedia asks
    # clients to identify themselves; keep this user agent descriptive.
    ENTITY_CONTEXT_RATE_LIMIT_PER_MINUTE: int = 30
    ENTITY_CONTEXT_DAILY_FETCH_LIMIT: int = 2_000
    ENTITY_CONTEXT_MAX_LABEL_CHARS: int = 80
    ENTITY_CONTEXT_MAX_EXTRACT_CHARS: int = 600
    ENTITY_CONTEXT_USER_AGENT: str = "IVAN/1.0 (+https://github.com/KivicDu/yt-mindmap)"

    # ADR 0012: audio fallback for videos with no captions. Off by default —
    # enabling it starts billable audio uploads and model calls. The separate
    # daily counter keeps the general AI allowance untouched.
    ASR_ENABLED: bool = False
    ASR_MODEL: str = "gemini-2.5-flash"
    ASR_MAX_VIDEO_SECONDS: int = 10_800
    ASR_DAILY_LIMIT_PER_USER: int = 3
    ASR_MAX_CONCURRENCY: int = 2
    ASR_JOB_TTL_SECONDS: int = 3_600
    ASR_AUDIO_BITRATE: str = "32k"

    @model_validator(mode="after")
    def _guard_production_secret(self) -> "Settings":
        """Fail closed instead of serving forgeable tokens in production."""
        if self.APP_ENV in {"staging", "production"}:
            secret = self.JWT_SECRET_KEY.strip()
            if (
                not secret
                or secret.lower().startswith(INSECURE_SECRET_PREFIXES)
                or len(secret) < MIN_PRODUCTION_SECRET_LENGTH
            ):
                raise ValueError(
                    "JWT_SECRET_KEY must be a unique value of at least "
                    f"{MIN_PRODUCTION_SECRET_LENGTH} characters, without a "
                    f"development prefix, in {self.APP_ENV}"
                )
        return self

    @model_validator(mode="after")
    def _guard_debug_email_links(self) -> "Settings":
        """Never bypass the inbox with one-time links on a public server."""
        if self.APP_ENV in {"staging", "production"} and self.DEBUG_EMAIL_LINKS:
            raise ValueError(f"DEBUG_EMAIL_LINKS must be false in {self.APP_ENV}")
        return self

    @model_validator(mode="after")
    def _guard_production_cookie(self) -> "Settings":
        """A session cookie sent over plaintext HTTP is a stolen session."""
        if self.APP_ENV in {"staging", "production"}:
            if not self.COOKIE_SECURE:
                raise ValueError(
                    "COOKIE_SECURE must be true when cookies are used over "
                    f"HTTPS in {self.APP_ENV}"
                )
            if self.COOKIE_SAMESITE not in {"lax", "strict", "none"}:
                raise ValueError("COOKIE_SAMESITE must be lax, strict or none")
        return self

    @property
    def refresh_allowed_origins(self) -> set[str]:
        """Origins whose scripts may call /api/auth/refresh with the cookie."""

        def origin_of(url: str) -> str | None:
            parsed = urlsplit(url)
            if parsed.scheme in {"http", "https"} and parsed.netloc:
                return f"{parsed.scheme}://{parsed.netloc}"
            return None

        origins = {origin_of(self.FRONTEND_URL), origin_of(self.OAUTH_CALLBACK_BASE)}
        origins.update(
            item.strip().rstrip("/")
            for item in self.REFRESH_ALLOWED_ORIGINS.split(",")
            if item.strip()
        )
        # Local development is commonly opened at both loopback spellings of
        # the same Vite server. Treat them as one origin so 127.0.0.1 works
        # without weakening production's exact-origin rule.
        if self.APP_ENV not in {"staging", "production"}:
            for origin in list(origins):
                if not origin:
                    continue
                parsed = urlsplit(origin)
                if parsed.hostname not in {"localhost", "127.0.0.1"}:
                    continue
                twin = "127.0.0.1" if parsed.hostname == "localhost" else "localhost"
                port = f":{parsed.port}" if parsed.port else ""
                origins.add(f"{parsed.scheme}://{twin}{port}")
        return {value for value in origins if value}

    @property
    def study_requires_allowlist(self) -> bool:
        """ADR 0021: study is open unless the owner explicitly closes it.

        The deprecated ADR 0019 variable is honoured only when the new one is
        absent, so a deployment can migrate one variable at a time without
        silently changing its gate.
        """

        if self.CONTENT_STUDY_REQUIRE_ALLOWLIST is not None:
            return self.CONTENT_STUDY_REQUIRE_ALLOWLIST
        if self.CONTENT_REQUIRE_ALLOWLIST is not None:
            return self.CONTENT_REQUIRE_ALLOWLIST
        return False

    @property
    def is_sqlite(self) -> bool:
        return self.DATABASE_URL.startswith("sqlite")

    @property
    def refresh_cookie_max_age(self) -> int:
        return self.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60


@lru_cache
def get_settings() -> Settings:
    return Settings()
