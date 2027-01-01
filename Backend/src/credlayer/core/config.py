import json
from functools import lru_cache
from typing import Annotated

from pydantic import Field, SecretStr, computed_field, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    environment: str = "development"
    log_level: str = "INFO"

    api_v1_prefix: str = "/api/v1"
    cors_origins: Annotated[list[str], NoDecode] = Field(
        default_factory=lambda: [
            "http://localhost:3000",
            "http://127.0.0.1:3000",
            "http://localhost:5173",
            "https://www.credlayer.org",
            "https://credlayer.org",
            "https://credlayer1.vercel.app",
            "https://credlayer.vercel.app",
        ]
    )
    cors_origin_regex: str | None = Field(default=None, validation_alias="CORS_ORIGIN_REGEX")
    debug_routes_enabled: bool = False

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
        if isinstance(value, str) and not value.strip():
            return None
        return value

    database_url: str | None = None
    redis_url: str | None = None
    solana_rpc_url: str | None = None
    helius_api_key: SecretStr | None = None
    # Existing SAS relayer (blockchain/relayer); used read-only to verify attestations.
    relayer_url: str | None = None
    relayer_api_key: SecretStr | None = None
    siws_chain_id: str = "solana:mainnet"
    relayer_timeout_seconds: float = Field(default=8.0, gt=0, le=60)
    solana_history_limit: int = Field(default=100, ge=1, le=1000)
    signal_cache_ttl_seconds: int = Field(default=300, ge=0, le=86400)
    rpc_timeout_seconds: float = Field(default=8.0, gt=0, le=60)
    rpc_deadline_seconds: float = Field(default=25.0, gt=0, le=120)
    rpc_concurrency: int = Field(default=4, ge=1, le=20)

    supabase_url: str | None = None
    supabase_service_role_key: str | None = None

    @computed_field
    @property
    def solana_endpoint(self) -> str | None:
        if self.solana_rpc_url:
            return self.solana_rpc_url
        if self.helius_api_key:
            return (
                f"https://mainnet.helius-rpc.com/?api-key={self.helius_api_key.get_secret_value()}"
            )
        return None

    def configuration_errors(self) -> list[str]:
        errors = []
        if not self.database_url:
            errors.append("DATABASE_URL is not configured")
        if not self.solana_endpoint and not (self.relayer_url and self.relayer_api_key):
            errors.append("Configure SOLANA_RPC_URL, HELIUS_API_KEY, or the SAS relayer")
        return errors


@lru_cache
def get_settings() -> Settings:
    return Settings()
