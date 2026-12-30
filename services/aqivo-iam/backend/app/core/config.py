"""Application settings loaded from environment variables via Pydantic v2."""
from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    environment: str = "development"
    app_name: str = "Aqivo IAM"
    api_v1_prefix: str = "/api/v1"
    database_url: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/aqivo_iam"
    redis_url: str = "redis://localhost:6379/0"

    jwt_secret_key: str = "dev-insecure-change-in-production-64-char-minimum-secret-key"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 15
    refresh_token_expire_days: int = 14
    idle_timeout_minutes: int = 60

    max_login_attempts: int = 5
    lockout_minutes: int = 15

    cors_origins: str = "http://localhost:3000,http://localhost:5173"
    cookie_secure: bool = False
    cookie_samesite: str = "lax"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
