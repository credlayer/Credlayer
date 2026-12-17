import json
from functools import lru_cache

from pydantic import Field, SecretStr, computed_field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    environment: str = "development"
    log_level: str = "INFO"

    api_v1_prefix: str = "/api/v1"
    cors_origins: list[str] = Field(
        default_factory=lambda: ["http://localhost:5173", "http://localhost:3000"]
    )

    database_url: str | None = None
    redis_url: str | None = None
    solana_rpc_url: str | None = None
    helius_api_key: SecretStr | None = None
    screening_api_key: SecretStr | None = None
    solana_history_limit: int = Field(default=100, ge=1, le=1000)
    signal_cache_ttl_seconds: int = Field(default=300, ge=0, le=86400)
    rpc_timeout_seconds: float = Field(default=8.0, gt=0, le=60)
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
        if not self.solana_endpoint:
            errors.append("Set SOLANA_RPC_URL or HELIUS_API_KEY")
        if not self.screening_api_key:
            errors.append("SCREENING_API_KEY is not configured")
        return errors


@lru_cache
def get_settings() -> Settings:
    return Settings()
