from __future__ import annotations

import numpy as np
import pandas as pd
from PIL import Image, ImageFilter

from app.data.catalog import ANGLES
from app.features.listing import completeness_score, missing_items
from app.features.photos import analyze_image, photo_score, score_photo_set
from app.features.price_position import ComparableRule, comparables, price_position


def _listing(**overrides: object) -> pd.DataFrame:
    row: dict[str, object] = {
        "description_length": 400, "has_trim": True, "features_count": 10,
        "has_service_history": True, "has_history_report": True, "has_colors": True,
        "photo_count": 30, "share_dark": 0.0, "share_blurry": 0.0,
        **{f"angle_{a}": True for a in ANGLES},
    }  # fmt: skip
    row.update(overrides)
    return pd.DataFrame([row])


def test_complete_listing_scores_100() -> None:
    assert completeness_score(_listing()).iat[0] == 100


def test_missing_items_are_named() -> None:
    df = _listing(has_service_history=False, description_length=50)
    assert completeness_score(df).iat[0] == 65
    labels = {item.label for item in missing_items(df.iloc[0])}
    assert labels == {"Service history", "Description of at least 300 characters"}


def test_zero_photos_scores_zero() -> None:
    df = _listing(photo_count=0, **{f"angle_{a}": False for a in ANGLES})
    assert photo_score(df).iat[0] == 0


def test_dark_or_blurry_photos_score_lower() -> None:
    clean = photo_score(_listing()).iat[0]
    assert clean == 100
    assert photo_score(_listing(share_dark=0.5)).iat[0] < clean
    assert photo_score(_listing(share_blurry=0.5)).iat[0] < clean


def _lot(prices: list[float]) -> pd.DataFrame:
    n = len(prices)
    return pd.DataFrame(
        {
            "vin": [f"V{i}" for i in range(n)], "make": "Toyota", "model": "Camry",
            "make_model": "Toyota Camry", "body_type": "sedan", "year": 2021,
            "mileage": np.linspace(30000, 40000, n), "list_price": prices,
            "date_listed": pd.Timestamp("2026-06-01"),
        }
    )  # fmt: skip


def test_price_percentile_on_a_small_known_lot() -> None:
    lot = _lot([20000, 21000, 22000, 23000, 24000, 30000])
    pos = price_position(lot, ComparableRule(min_count=5))
    top = pos.iloc[-1]
    assert top["price_percentile"] == 100
    assert top["comps_count"] == 5
    assert top["comps_level"] == "model"
    assert pos.iloc[0]["price_percentile"] == 0


def test_comparables_respect_the_time_window() -> None:
    lot = _lot([20000, 21000, 22000, 23000, 24000, 25000, 26000])
    lot.loc[6, "date_listed"] = pd.Timestamp("2025-01-01")
    _, comps = comparables(lot, "V0", ComparableRule(min_count=3))
    assert "V6" not in set(comps["vin"])


def test_rare_model_falls_back_to_make_and_body() -> None:
    lot = _lot([20000, 21000, 22000, 23000, 24000, 25000])
    lot.loc[0, ["model", "make_model"]] = ["Corolla", "Toyota Corolla"]
    pos = price_position(lot, ComparableRule(min_count=5))
    assert pos.iloc[0]["comps_level"] == "make_body"
    assert pos.iloc[0]["comps_count"] == 5


def test_image_analysis_flags_dark_and_blurry() -> None:
    rng = np.random.default_rng(0)
    sharp = Image.fromarray(rng.integers(90, 255, (120, 160), dtype=np.uint8))
    dark = Image.fromarray(np.full((120, 160), 30, dtype=np.uint8))
    blurry = sharp.filter(ImageFilter.GaussianBlur(6))
    assert not analyze_image(sharp).is_dark and not analyze_image(sharp).is_blurry
    assert analyze_image(dark).is_dark
    assert analyze_image(blurry).is_blurry
    good = score_photo_set([analyze_image(sharp)] * 25, angles_covered=6)
    bad = score_photo_set([analyze_image(dark)] * 25, angles_covered=6)
    assert good == 100 and bad < good
    assert score_photo_set([]) == 0
