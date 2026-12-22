"""Settings and thresholds. Every value can be overridden with an environment variable."""

from __future__ import annotations

from datetime import date
from functools import lru_cache
from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=(REPO_ROOT / ".env"), extra="ignore")

    # Status thresholds (blueprint section 5.7)
    aging_ratio: float = 1.5
    aging_min_gap_days: float = 10.0
    watch_ratio: float = 1.1
    at_risk_probability: float = 0.8

    # Demo data
    seed_vehicle_count: int = 4000
    random_seed: int = 42
    as_of_date: date = date(2026, 12, 15)

    # Training
    maturity_days: int = 150
    test_share: float = 0.2
    boosting_rounds: int = 400

    # Comparables
    comparables_window_days: int = 90
    min_comparables: int = 5

    # Paths
    data_path: Path = REPO_ROOT / "data" / "seed" / "vehicles.csv"
    model_dir: Path = REPO_ROOT / "models"
    # Real-market data (Kaggle US Used Cars, converted by scripts/kaggle_convert.py) and the
    # optional photo recognizer (backend/recognizer, runs from its own environment).
    kaggle_dir: Path = REPO_ROOT / "data" / "kaggle"
    recognizer_url: str = "http://127.0.0.1:8010"
    # Where an imported dealer inventory is kept (the sample data is never overwritten)
    upload_path: Path = REPO_ROOT / "data" / "uploads" / "inventory.csv"

    # Optional LLM listing rewrite: none, groq or ollama
    llm_provider: str = "none"
    llm_base_url: str = ""
    llm_model: str = ""
    llm_api_key: str = ""
    llm_timeout_seconds: float = 12.0

    # Frontend origin allowed by CORS
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    @field_validator("data_path", "model_dir", "kaggle_dir", "upload_path")
    @classmethod
    def _from_repo_root(cls, v: Path) -> Path:
        """Relative paths (for example in .env) are relative to the project folder."""
        return v if v.is_absolute() else REPO_ROOT / v


@lru_cache
def get_settings() -> Settings:
    return Settings()
