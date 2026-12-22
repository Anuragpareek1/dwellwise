from __future__ import annotations

import pandas as pd
import pytest

from app.data.generate import generate
from app.data.loader import SchemaError, clean
from app.features.build import FEATURES, LEAKAGE_COLUMNS
from app.state import AppState


def test_generator_is_deterministic() -> None:
    a = generate(n=200, seed=7)
    b = generate(n=200, seed=7)
    pd.testing.assert_frame_equal(a, b)
    assert a["is_synthetic"].all()


def test_loader_removes_duplicates_and_bad_rows() -> None:
    raw = generate(n=300, seed=3)
    result = clean(raw)
    assert result.frame["vin"].is_unique
    assert result.frame["list_price"].notna().all()
    assert any("duplicate" in w for w in result.warnings)
    assert any("missing price" in w for w in result.warnings)


def test_duplicate_vin_keeps_most_recent_listing() -> None:
    raw = generate(n=100, seed=5)
    dup = raw.iloc[[10]].copy()
    dup["date_listed"] = "2020-01-01"
    dup["photo_count"] = 999
    out = clean(pd.concat([raw, dup])).frame
    assert out.loc[out["vin"] == dup["vin"].iat[0], "photo_count"].iat[0] != 999


def test_loader_rejects_missing_columns() -> None:
    with pytest.raises(SchemaError):
        clean(pd.DataFrame({"vin": ["X"]}))


def test_no_leakage_columns_in_features() -> None:
    assert not (LEAKAGE_COLUMNS & set(FEATURES))
    assert not any(f.startswith("gt_") for f in FEATURES)


def test_model_beats_baseline_by_25_percent(state: AppState) -> None:
    m = state.model.metrics
    assert m["mae_days"] < m["baseline_mae_days"]
    assert m["improvement_pct"] >= 25


def test_prediction_interval_is_calibrated(state: AppState) -> None:
    assert 0.72 <= state.model.metrics["interval80_coverage"] <= 0.88


def test_training_uses_only_matured_listings(state: AppState) -> None:
    m = state.model.metrics
    assert m["listings_recent_excluded"] > 0
    assert m["n_train"] + m["n_test"] < m["listings_total"]
