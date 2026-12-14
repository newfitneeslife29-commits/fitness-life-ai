"""Application settings, read from environment variables (see ../.env.example).

Secrets are only ever read here, on the server. Nothing in this module is sent
to the browser.
"""
from __future__ import annotations

from functools import lru_cache

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # --- core ---
    environment: str = Field("development", description="development | test | production")
    database_url: str = "postgresql+psycopg://postgres@/pdai?host=/tmp"
    redis_url: str | None = None  # optional; used for rate limiting when set
    app_base_url: str = "http://localhost:3000"
    allowed_origins: str = "http://localhost:3000"

    # Fernet key (urlsafe base64, 32 bytes) used to encrypt integration credentials at rest.
    secrets_encryption_key: str | None = None
    session_ttl_hours: int = 24 * 7
    cookie_secure: bool = False  # set true behind HTTPS
    allow_registration: bool = True

    # --- cost control defaults ---
    default_job_budget_usd: float = 2.0
    org_daily_budget_usd: float = 10.0
    user_daily_budget_usd: float = 10.0
    hard_max_job_budget_usd: float = 50.0
    default_max_requests_per_job: int = 400

    # --- LLM (Anthropic Claude) ---
    anthropic_api_key: str | None = None
    # Bring-your-own-key: paid providers (Claude, Higgsfield) only use the credentials each
    # organisation connects in Integrations. Set true only for a single-tenant/self-hosted
    # install where the server owner pays for every organisation.
    allow_server_paid_credentials: bool = False
    llm_model: str = "claude-opus-5-5"
    llm_effort: str = "low"  # low | medium | high ...
    llm_max_tokens: int = 8000

    # --- research sources ---
    # Wikimedia and others require a descriptive UA with contact info: set your own URL/email in production.
    http_user_agent: str = "ProductDiscoveryAI/0.1 (market research tool; https://github.com/)"
    stackexchange_key: str | None = None  # optional, raises daily quota from 300 to 10k
    reddit_client_id: str | None = None
    reddit_client_secret: str | None = None
    ebay_client_id: str | None = None
    ebay_client_secret: str | None = None
    aliexpress_app_key: str | None = None
    aliexpress_app_secret: str | None = None
    aliexpress_tracking_id: str | None = None
    cj_api_key: str | None = None
    meta_ad_library_token: str | None = None

    # --- video generation ---
    # Higgsfield credential in the documented "KEY_ID:KEY_SECRET" form.
    hf_api_key: str | None = None
    higgsfield_base_url: str = "https://api.higgsfield.ai"
    higgsfield_default_video_model: str = "minimax/hailuo-2.3/standard/image-to-video"

    # --- storage ---
    storage_backend: str = "local"  # local | s3
    storage_local_dir: str = "./storage"
    s3_bucket: str | None = None
    s3_endpoint_url: str | None = None
    s3_region: str | None = None
    aws_access_key_id: str | None = None
    aws_secret_access_key: str | None = None

    # --- worker ---
    worker_poll_seconds: float = 2.0
    worker_lease_seconds: int = 120

    @field_validator("database_url")
    @classmethod
    def _psycopg_driver(cls, v: str) -> str:
        # Hosting providers (Railway, Heroku, Supabase) hand out plain postgres:// URLs.
        for prefix in ("postgres://", "postgresql://"):
            if v.startswith(prefix):
                return "postgresql+psycopg://" + v[len(prefix):]
        return v

    @property
    def is_production(self) -> bool:
        return self.environment == "production"

    @property
    def origins(self) -> list[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
