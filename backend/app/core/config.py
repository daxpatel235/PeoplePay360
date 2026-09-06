"""Application configuration loaded from environment / .env."""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", extra="ignore"
    )

    # Database. Postgres is the production target; SQLite is supported so the
    # stack runs with no database server installed.
    DATABASE_URL: str = "sqlite:///./peoplepay360.db"

    # Auth
    JWT_SECRET_KEY: str = "change-me-in-production"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 480

    # CORS - comma separated
    CORS_ORIGINS: str = "http://localhost:3000,http://127.0.0.1:3000"

    # Email
    EMAIL_MODE: str = "mock"  # "mock" | "smtp"
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USERNAME: str = ""
    SMTP_PASSWORD: str = ""
    EMAIL_FROM: str = "payroll@peoplepay360.local"

    # Optional local AI - never required for the app to function
    OLLAMA_BASE_URL: str = "http://localhost:11434"
    OLLAMA_MODEL: str = "llama3.2"
    AI_ENABLED: bool = False

    # Employee document storage. Files are written under this directory and
    # only ever served back through an authenticated endpoint - the directory
    # is deliberately NOT mounted as static files, because these are ID proofs
    # and signed contracts that must stay behind the same per-employee
    # ownership check the metadata uses.
    UPLOAD_DIR: str = "./uploads"
    MAX_UPLOAD_BYTES: int = 10 * 1024 * 1024  # 10 MB

    APP_ENV: str = "development"
    LOG_LEVEL: str = "INFO"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def is_sqlite(self) -> bool:
        return self.DATABASE_URL.startswith("sqlite")


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
