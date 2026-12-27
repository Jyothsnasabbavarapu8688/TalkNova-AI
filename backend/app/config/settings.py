import logging
import os
import re
from typing import List
from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

logger = logging.getLogger(__name__)
DEFAULT_GEMINI_MODEL = "gemini-3-flash-preview"
_GEMINI_MODEL_RE = re.compile(r"^gemini-[a-zA-Z0-9._-]+$")


class Settings(BaseSettings):
    """
    Central environment-driven configuration for TalkNova AI.
    Supports SQLite for local development and PostgreSQL for production.
    """
    # Core Application
    APP_NAME: str = "TalkNova AI"
    APP_VERSION: str = "2.0.0"
    APP_ENV: str = "development"
    DEBUG: bool = False
    API_V1_STR: str = "/api/v1"
    HOST: str = "0.0.0.0"
    PORT: int = 8000

    # Security & CORS
    SECRET_KEY: str = Field(default="", validation_alias="SECRET_KEY")
    ALGORITHM: str = "HS256"
    CORS_ORIGINS: str = Field(
        default="http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000,http://127.0.0.1:3000",
        validation_alias="CORS_ORIGINS"
    )

    # Database (SQLite locally, PostgreSQL in production)
    DATABASE_URL: str = "sqlite:///./data/talknova.db"

    # File Upload & Retention
    AUDIO_UPLOAD_DIR: str = "static/uploads"
    MAX_CONTENT_LENGTH: int = 20 * 1024 * 1024  # 20 MB
    RETAIN_AUDIO_DEFAULT: bool = True
    CLEANUP_INTERVAL_MINUTES: int = 15

    # Speech & AI Pipeline
    WHISPER_MODEL_NAME: str = "tiny"
    WHISPER_ENGINE: str = "auto"  # "auto" (prefers faster-whisper), "faster_whisper", or "transformers"
    WHISPER_COMPUTE_TYPE: str = "int8"  # CTranslate2 compute type for faster-whisper on CPU
    PRELOAD_WHISPER: bool = False
    MODEL_CACHE_DIR: str = "ai/models"
    GEMINI_API_KEY: str | None = Field(default=None, validation_alias="GEMINI_API_KEY")
    GEMINI_MODEL: str = "gemini-3-flash-preview"
    GEMINI_TIMEOUT_SECONDS: float = 20.0

    # Configurable Scoring Weights (must sum to 1.0; normalized automatically if needed)
    WEIGHT_FLUENCY: float = 0.22
    WEIGHT_CLARITY: float = 0.22
    WEIGHT_VOCABULARY: float = 0.16
    WEIGHT_DELIVERY: float = 0.22
    WEIGHT_GRAMMAR: float = 0.18

    # Logging
    LOG_LEVEL: str = "INFO"
    LOG_FILE: str = "logs/talknova.log"
    LOG_FORMAT: str = "text"  # "text" or "json"

    @field_validator("DEBUG", mode="before")
    @classmethod
    def parse_debug(cls, v):
        if isinstance(v, bool):
            return v
        if isinstance(v, str):
            return v.strip().lower() in {"1", "true", "yes", "on", "debug"}
        return False

    @field_validator("GEMINI_MODEL", mode="before")
    @classmethod
    def validate_gemini_model(cls, v):
        if not isinstance(v, str):
            return DEFAULT_GEMINI_MODEL
        cleaned = v.strip()
        if cleaned.startswith("models/"):
            cleaned = cleaned[len("models/"):]
        if not cleaned or not _GEMINI_MODEL_RE.fullmatch(cleaned):
            logger.warning(
                "Invalid GEMINI_MODEL '%s'; falling back to '%s'.",
                cleaned or "(empty)",
                DEFAULT_GEMINI_MODEL,
            )
            return DEFAULT_GEMINI_MODEL
        return cleaned

    @property
    def cors_origins_list(self) -> List[str]:
        origins = [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]
        return origins or ["http://localhost:5173"]

    @property
    def scoring_weights(self) -> dict[str, float]:
        raw = {
            "fluency": max(0.0, self.WEIGHT_FLUENCY),
            "clarity": max(0.0, self.WEIGHT_CLARITY),
            "vocabulary": max(0.0, self.WEIGHT_VOCABULARY),
            "delivery": max(0.0, self.WEIGHT_DELIVERY),
            "grammar": max(0.0, self.WEIGHT_GRAMMAR),
        }
        total = sum(raw.values())
        if total <= 0:
            return {"fluency": 0.22, "clarity": 0.22, "vocabulary": 0.16, "delivery": 0.22, "grammar": 0.18}
        return {k: round(v / total, 4) for k, v in raw.items()}

    @property
    def async_database_url(self) -> str:
        url = self.DATABASE_URL.strip()
        if url.startswith("sqlite+aiosqlite://"):
            return url
        if url.startswith("sqlite:///"):
            return url.replace("sqlite:///", "sqlite+aiosqlite:///", 1)
        if url.startswith("postgres://"):
            return url.replace("postgres://", "postgresql+asyncpg://", 1)
        if url.startswith("postgresql://") and "+asyncpg" not in url:
            return url.replace("postgresql://", "postgresql+asyncpg://", 1)
        return url

    @property
    def gemini_configured(self) -> bool:
        key = (self.GEMINI_API_KEY or "").strip()
        return bool(key) and key not in {"YOUR_GEMINI_API_KEY_HERE", "your_gemini_api_key_here"}

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore"
    )


settings = Settings()

# Do not silently ship a weak hardcoded secret in production.
if settings.APP_ENV.lower() == "production" and not settings.SECRET_KEY:
    # Keep startup resilient with ephemeral notice; real deployments should inject SECRET_KEY.
    settings.SECRET_KEY = os.urandom(32).hex()
elif not settings.SECRET_KEY:
    settings.SECRET_KEY = os.urandom(32).hex()
