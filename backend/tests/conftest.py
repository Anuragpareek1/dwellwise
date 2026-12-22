"""Shared fixtures. Tests use their own data and model folders, never the repo's."""

from __future__ import annotations

import os
import tempfile
from collections.abc import Iterator
from pathlib import Path

_TMP = Path(tempfile.mkdtemp(prefix="dwellwise-tests-"))
os.environ["DATA_PATH"] = str(_TMP / "vehicles.csv")
os.environ["MODEL_DIR"] = str(_TMP / "models")
os.environ["UPLOAD_PATH"] = str(_TMP / "uploads" / "inventory.csv")
os.environ["LLM_PROVIDER"] = "none"
# Tests always use the sample data at its own date, whatever the local .env says.
os.environ["AS_OF_DATE"] = "2026-12-15"
os.environ["KAGGLE_DIR"] = str(_TMP / "no-kaggle")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.state import AppState, build_state  # noqa: E402


@pytest.fixture(scope="session")
def state() -> AppState:
    return build_state()


@pytest.fixture(scope="session")
def client() -> Iterator[TestClient]:
    from app.main import app

    with TestClient(app) as c:
        yield c
