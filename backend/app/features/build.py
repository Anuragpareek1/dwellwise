"""Feature table, factor groups and the best-practice reference listing."""

from __future__ import annotations

import pandas as pd

from app.config import get_settings
from app.data.catalog import ANGLES, STORES
from app.features.listing import completeness_score
from app.features.photos import angle_coverage, photo_score
from app.features.price_position import ComparableRule, price_position

NUMERIC_FEATURES: tuple[str, ...] = (
    "age_years",
    "mileage",
    "mileage_per_year",
    "segment_popularity",
    "photo_count",
    "share_dark",
    "share_blurry",
    "angle_coverage",
    "photo_score",
    "description_length",
    "features_count",
    "completeness_score",
    "price_percentile",
    "price_percentile_adj",
    "price_vs_median_pct",
    "month_listed",
)
CATEGORICAL_FEATURES: tuple[str, ...] = ("make_model", "body_type", "store_id", "store_body")
FEATURES: tuple[str, ...] = NUMERIC_FEATURES + CATEGORICAL_FEATURES

# Never features: they are the outcome (leakage rule, blueprint 5.4).
LEAKAGE_COLUMNS: frozenset[str] = frozenset({"days_on_lot", "days_to_sell", "sold"})

FACTORS: tuple[str, ...] = ("photos", "listing", "price", "store")
FACTOR_LABELS: dict[str, str] = {
    "photos": "Photo quality",
    "listing": "Listing completeness",
    "price": "Price position",
    "store": "Store fit",
}
# Feature groups for the SHAP view. Context groups are things a manager cannot change.
SHAP_GROUPS: dict[str, tuple[str, ...]] = {
    "photos": ("photo_count", "share_dark", "share_blurry", "angle_coverage", "photo_score"),
    "listing": ("description_length", "features_count", "completeness_score"),
    "price": ("price_percentile", "price_percentile_adj", "price_vs_median_pct"),
    "store": ("store_id", "store_body"),
    "vehicle": (
        "age_years",
        "mileage",
        "mileage_per_year",
        "make_model",
        "body_type",
        "segment_popularity",
    ),
    "season": ("month_listed",),
}
SHAP_LABELS = {**FACTOR_LABELS, "vehicle": "Vehicle and demand", "season": "Month listed"}

BEST_PHOTO_COUNT = 30
BEST_DESCRIPTION_LENGTH = 600
BEST_FEATURES_COUNT = 12


def recompute_derived(frame: pd.DataFrame) -> pd.DataFrame:
    """Recompute scores from raw listing columns (used after any what-if change)."""
    df = frame.copy()
    df["angle_coverage"] = angle_coverage(df)
    df["photo_score"] = photo_score(df)
    df["completeness_score"] = completeness_score(df)
    df["store_body"] = df["store_id"].astype(str) + ":" + df["body_type"].astype(str)
    return df


def build_features(frame: pd.DataFrame) -> pd.DataFrame:
    """Add every model feature to a cleaned lot frame. Keeps all original columns."""
    settings = get_settings()
    df = frame.copy()
    listed = df["date_listed"]
    df["age_years"] = (listed.dt.year - df["year"] + listed.dt.day_of_year / 365 - 0.5).clip(
        lower=0
    )
    df["mileage_per_year"] = df["mileage"] / df["age_years"].clip(lower=0.5)
    df["month_listed"] = listed.dt.month
    rule = ComparableRule(settings.comparables_window_days, settings.min_comparables)
    if "source" in df and df["source"].nunique() > 1:
        # Real and sample cars are never each other's comparables.
        pos = pd.concat([price_position(g, rule) for _, g in df.groupby("source", sort=False)])
        df = df.join(pos)
    else:
        df = df.join(price_position(df, rule))
    return recompute_derived(df)


def model_matrix(frame: pd.DataFrame) -> pd.DataFrame:
    """Feature columns in a fixed order with fixed categories."""
    from app.data.catalog import MODELS

    x = frame.loc[:, list(FEATURES)].copy()
    categories = {
        "make_model": sorted(m.make_model for m in MODELS),
        "body_type": sorted({m.body_type for m in MODELS}),
        "store_id": sorted(STORES),
        "store_body": sorted({f"{s}:{m.body_type}" for s in STORES for m in MODELS}),
    }
    for col, cats in categories.items():
        x[col] = pd.Categorical(x[col].astype(str), categories=cats)
    for col in NUMERIC_FEATURES:
        x[col] = x[col].astype(float)
    return x


def reset_factor(
    frame: pd.DataFrame, factor: str, best_store: pd.Series | None = None
) -> pd.DataFrame:
    """Move one factor to best practice, leaving everything else as listed.

    Price is never changed. The price reset only moves the *position* features to the market
    middle (percentile at most 50, at most 0% over the median), which is what "market-priced"
    means in the benchmark.
    """
    df = frame.copy()
    if factor == "photos":
        df["photo_count"] = df["photo_count"].clip(lower=BEST_PHOTO_COUNT)
        df["share_dark"] = 0.0
        df["share_blurry"] = 0.0
        for angle in ANGLES:
            df[f"angle_{angle}"] = True
    elif factor == "listing":
        df["description_length"] = df["description_length"].clip(lower=BEST_DESCRIPTION_LENGTH)
        df["features_count"] = df["features_count"].clip(lower=BEST_FEATURES_COUNT)
        for col in ("has_trim", "has_service_history", "has_history_report", "has_colors"):
            df[col] = True
    elif factor == "price":
        df["price_percentile"] = df["price_percentile"].clip(upper=50)
        df["price_percentile_adj"] = df["price_percentile_adj"].clip(upper=50)
        df["price_vs_median_pct"] = df["price_vs_median_pct"].clip(upper=0)
    elif factor == "store":
        if best_store is None:
            raise ValueError("store reset needs best_store")
        df["store_id"] = best_store.to_numpy()
    else:
        raise ValueError(f"unknown factor {factor}")
    return recompute_derived(df)
