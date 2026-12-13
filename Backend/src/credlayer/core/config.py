import json
from functools import lru_cache

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    environment: str = "development"
    log_level: str = "INFO"

    api_v1_prefix: str = "/api/v1"
    cors_origins: list[str] = Field(
        default_factory=lambda: [
            "http://localhost:3000",
            "http://127.0.0.1:3000",
            "http://localhost:5173",
            "https://credlayer1.vercel.app",
        ]
    )
    cors_origin_regex: str | None = Field(default=None, validation_alias="CORS_ORIGIN_REGEX")

    @field_validator("cors_origins", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: object) -> object:
        if not isinstance(value, str):
            return value
        text = value.strip()
        if not text:
            return []
        if text.startswith("["):
            return json.loads(text)
        return [part.strip() for part in text.split(",") if part.strip()]

    @field_validator("cors_origin_regex", mode="before")
    @classmethod
    def parse_cors_origin_regex(cls, value: object) -> object:
        if value is None:
            return None
        if isinstance(value, str) and not value.strip():
            return None
        return value

    database_url: str = "postgresql+asyncpg://credlayer:credlayer@localhost:5432/credlayer"

    @field_validator("database_url", mode="after")
    @classmethod
    def _use_asyncpg_driver(cls, value: str) -> str:
        # Railway/Supabase provide plain postgres:// or postgresql:// URLs,
        # which SQLAlchemy maps to psycopg2. The app is async and uses asyncpg.
        for prefix in ("postgres://", "postgresql://"):
            if value.startswith(prefix):
                return "postgresql+asyncpg://" + value[len(prefix) :]
        return value

    redis_url: str | None = None  # Optional: if not set, Redis features will be disabled

    # Must be configured to the deployed scoring service in each environment.
    ml_service_url: str | None = Field(default=None, alias="ML_SERVICE_URL")

    # Solana attestation relayer service URL
    relayer_url: str | None = Field(default=None, alias="RELAYER_URL")
    relayer_service_url: str | None = Field(default=None, alias="RELAYER_SERVICE_URL")
    relayer_api_key: str | None = None
    debug_routes_enabled: bool = False
    solana_rpc_url: str | None = Field(default=None, alias="SOLANA_RPC_URL")

    # Reserved for a future Supabase-backed identity provider (see CLAUDE.md
    # "Blockchain / Solana layer" auth notes) - unused until then.
    supabase_url: str | None = None
    supabase_service_role_key: str | None = None


@lru_cache
def get_settings() -> Settings:
    return Settings()
