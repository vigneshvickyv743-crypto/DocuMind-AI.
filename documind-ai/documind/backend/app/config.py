from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg://documind:documind@localhost:5432/documind"
    secret_key: str = Field(min_length=32)
    access_token_minutes: int = 480
    anthropic_api_key: str = Field(min_length=10)
    claude_model: str = "claude-sonnet-5-5"
    cors_origins: str = "http://localhost:5173"
    upload_dir: str = "./uploads"
    max_upload_mb: int = 20
    max_doc_chars: int = 400_000       # extracted text kept per document
    ai_context_chars: int = 150_000    # characters sent to Claude per call
    admin_email: str | None = None
    admin_password: str | None = None
    allow_registration: bool = True

    @property
    def origins(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]


settings = get_settings()
