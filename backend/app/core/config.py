from functools import lru_cache
from pathlib import Path

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]


def normalize_postgres_url(url: str) -> str:
    cleaned = url.strip()
    if cleaned.startswith("postgresql://"):
        return cleaned.replace("postgresql://", "postgresql+psycopg://", 1)
    return cleaned


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    DATABASE_URL: str
    TEST_DATABASE_URL: str = ""
    JWT_SECRET: str
    JWT_EXPIRE_MINUTES: int = Field(default=60, ge=1)
    ADMIN_EMAIL: str = ""
    ADMIN_PASSWORD: str = ""
    ADMIN_FULL_NAME: str = "StockFlow Administrator"
    CORS_ORIGIN: str = "http://localhost:3000"
    DEFAULT_PAGE_SIZE: int = Field(default=20, ge=1, le=100)

    @field_validator("DATABASE_URL", "TEST_DATABASE_URL", mode="before")
    @classmethod
    def _normalize_urls(cls, value: str) -> str:
        if not value:
            return ""
        return normalize_postgres_url(value)


@lru_cache
def get_settings() -> Settings:
    return Settings()
