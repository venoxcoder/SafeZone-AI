from functools import lru_cache

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "SAFEZONE AI"
    environment: str = "development"
    api_v1_prefix: str = "/api/v1"

    database_url: str = "postgresql+psycopg://safezone:safezone@localhost:5432/safezone"

    jwt_secret_key: str = "change-me"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 15
    refresh_token_expire_days: int = 7

    argon2_time_cost: int = 3
    argon2_memory_cost: int = 65536
    argon2_parallelism: int = 4

    login_rate_limit_max_attempts: int = 5
    login_rate_limit_window_seconds: int = 300

    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    seed_admin_full_name: str = "SafeZone Administrator"
    seed_admin_email: str = "admin@safezone.local"
    seed_admin_username: str = "admin"
    seed_admin_password: str = "Pablik1212"

    upload_dir: str = "uploads"

    # District risk-scoring weights (must sum ~1.0; normalized at runtime anyway)
    risk_weight_severity: float = 0.30
    risk_weight_recency: float = 0.20
    risk_weight_reliability: float = 0.15
    risk_weight_verification: float = 0.15
    risk_weight_repetition: float = 0.20

    @field_validator("database_url")
    @classmethod
    def normalize_database_url(cls, v: str) -> str:
        # Managed hosts (Render etc.) hand out plain postgres:// URLs;
        # SQLAlchemy needs the explicit psycopg driver.
        for prefix in ("postgres://", "postgresql://"):
            if v.startswith(prefix):
                return "postgresql+psycopg://" + v[len(prefix):]
        return v

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
