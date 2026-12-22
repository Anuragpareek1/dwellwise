"""Load and validate a lot CSV: the seed file or a real dealer export with the same columns."""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path

import pandas as pd

from app.data.catalog import ANGLES

REQUIRED_COLUMNS: tuple[str, ...] = (
    "vin",
    "store_id",
    "make",
    "model",
    "body_type",
    "year",
    "mileage",
    "segment_popularity",
    "list_price",
    "date_listed",
    "photo_count",
    "share_dark",
    "share_blurry",
    "description_length",
    "has_trim",
    "features_count",
    "has_service_history",
    "has_history_report",
    "has_colors",
    "days_on_lot",
    "sold",
)

BOOL_COLUMNS: tuple[str, ...] = (
    "has_trim",
    "has_service_history",
    "has_history_report",
    "has_colors",
    "sold",
    *(f"angle_{a}" for a in ANGLES),
)


class SchemaError(ValueError):
    """The CSV is missing columns DwellWise needs."""


@dataclass
class LoadResult:
    frame: pd.DataFrame
    warnings: list[str] = field(default_factory=list)


def _to_bool(series: pd.Series) -> pd.Series:
    if series.dtype == bool:
        return series
    text = series.astype(str).str.strip().str.lower()
    return text.isin({"true", "1", "yes", "y", "t"})


def clean(frame: pd.DataFrame) -> LoadResult:
    """Validate, coerce types, drop unusable rows and de-duplicate VINs."""
    missing = [c for c in REQUIRED_COLUMNS if c not in frame.columns]
    if missing:
        raise SchemaError(f"Missing columns: {', '.join(missing)}")

    df = frame.copy()
    warnings: list[str] = []
    for angle in ANGLES:
        col = f"angle_{angle}"
        if col not in df.columns:
            df[col] = False
            warnings.append(f"Column {col} missing; treated as not photographed.")
    if "make_model" not in df.columns:
        df["make_model"] = df["make"].astype(str) + " " + df["model"].astype(str)
    if "days_to_sell" not in df.columns:
        df["days_to_sell"] = pd.NA
    if "is_synthetic" not in df.columns:
        df["is_synthetic"] = False

    for col in BOOL_COLUMNS:
        df[col] = _to_bool(df[col])
    if "photos_in_data" in df.columns:
        df["photos_in_data"] = df["photos_in_data"].isna() | _to_bool(df["photos_in_data"])
    numeric = (
        "year",
        "mileage",
        "segment_popularity",
        "list_price",
        "photo_count",
        "share_dark",
        "share_blurry",
        "description_length",
        "features_count",
        "days_on_lot",
        "days_to_sell",
    )
    for col in numeric:
        df[col] = pd.to_numeric(df[col], errors="coerce")
    df["date_listed"] = pd.to_datetime(df["date_listed"], errors="coerce")

    unusable = df["list_price"].isna() | df["mileage"].isna() | df["date_listed"].isna()
    if unusable.any():
        vins = ", ".join(df.loc[unusable, "vin"].astype(str).head(5))
        warnings.append(
            f"Excluded {int(unusable.sum())} rows with a missing price, mileage or listing date"
            f" (for example {vins})."
        )
        df = df.loc[~unusable]

    before = len(df)
    df = df.sort_values("date_listed").drop_duplicates("vin", keep="last")
    if len(df) < before:
        warnings.append(f"Removed {before - len(df)} older duplicate listings of the same VIN.")

    df["photo_count"] = df["photo_count"].fillna(0).clip(lower=0)
    df[["share_dark", "share_blurry"]] = df[["share_dark", "share_blurry"]].fillna(0).clip(0, 1)
    df["description_length"] = df["description_length"].fillna(0).clip(lower=0)
    df["features_count"] = df["features_count"].fillna(0).clip(lower=0)
    df["store_id"] = df["store_id"].astype(str)
    df = df.sort_values(["date_listed", "vin"]).reset_index(drop=True)
    return LoadResult(df, warnings)


def load_csv(path: Path) -> LoadResult:
    return clean(pd.read_csv(path))
