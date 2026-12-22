"""Non-price fixes and their predicted effect (requirements R8 and R14).

Each action changes only listing, photo or store fields, re-predicts, and reports the days it
would save against the car as listed today. Price is never an action.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass

import numpy as np
import pandas as pd

from app.data.catalog import ANGLES, STORES
from app.features.build import BEST_DESCRIPTION_LENGTH, recompute_derived
from app.features.photos import FULL_CREDIT_PHOTOS, missing_angles
from app.ml.predict import DaysModel

EFFORT_RANK = {"low": 1, "medium": 2, "high": 3}
LISTING_FIELDS = {
    "has_trim": "Trim",
    "has_service_history": "Service history",
    "has_history_report": "Vehicle history report",
    "has_colors": "Exterior and interior colours",
}
QUALITY_SHARE = 0.15


@dataclass(frozen=True)
class ActionSpec:
    key: str
    factor: str
    effort: str
    applies: Callable[[pd.DataFrame], pd.Series]
    apply: Callable[[pd.DataFrame], pd.DataFrame]
    title: Callable[[pd.Series], str]


def _set(df: pd.DataFrame, **values: object) -> pd.DataFrame:
    out = df.copy()
    for col, value in values.items():
        out[col] = value
    return out


def _add_photos(df: pd.DataFrame) -> pd.DataFrame:
    return _set(df, photo_count=df["photo_count"].clip(lower=FULL_CREDIT_PHOTOS))


def _add_angles(df: pd.DataFrame) -> pd.DataFrame:
    return _set(df, **{f"angle_{a}": True for a in ANGLES})


def _reshoot(df: pd.DataFrame) -> pd.DataFrame:
    return _set(df, share_dark=0.0, share_blurry=0.0)


def _fields(df: pd.DataFrame) -> pd.DataFrame:
    out = _set(df, **dict.fromkeys(LISTING_FIELDS, True))
    out["features_count"] = out["features_count"].clip(lower=8)
    return out


def _description(df: pd.DataFrame) -> pd.DataFrame:
    return _set(df, description_length=df["description_length"].clip(lower=BEST_DESCRIPTION_LENGTH))


def _bad_photos(row: pd.Series) -> int:
    share = min(1.0, float(row["share_dark"]) + float(row["share_blurry"]))
    return max(1, round(share * float(row["photo_count"])))


def _missing_fields(row: pd.Series) -> list[str]:
    names = [label for col, label in LISTING_FIELDS.items() if not bool(row[col])]
    if float(row["features_count"]) < 8:
        names.append("at least 8 listed features")
    return names


ACTIONS: tuple[ActionSpec, ...] = (
    ActionSpec(
        "add_photos",
        "photos",
        "low",
        lambda d: d["photo_count"] < FULL_CREDIT_PHOTOS,
        _add_photos,
        lambda r: (
            f"Add {FULL_CREDIT_PHOTOS - int(r['photo_count'])} photos to reach {FULL_CREDIT_PHOTOS}"
        ),
    ),
    ActionSpec(
        "add_angles",
        "photos",
        "medium",
        lambda d: sum(~d[f"angle_{a}"].astype(bool) for a in ANGLES) > 0,
        _add_angles,
        lambda r: "Add shots of the missing angles: " + ", ".join(missing_angles(r)),
    ),
    ActionSpec(
        "reshoot",
        "photos",
        "medium",
        lambda d: (
            (d["photo_count"] > 0)
            & ((d["share_dark"] >= QUALITY_SHARE) | (d["share_blurry"] >= QUALITY_SHARE))
        ),
        _reshoot,
        lambda r: f"Reshoot about {_bad_photos(r)} dark or blurry photos in daylight",
    ),
    ActionSpec(
        "listing_fields",
        "listing",
        "low",
        lambda d: ~d[list(LISTING_FIELDS)].astype(bool).all(axis=1) | (d["features_count"] < 8),
        _fields,
        lambda r: "Add: " + ", ".join(_missing_fields(r)),
    ),
    ActionSpec(
        "description",
        "listing",
        "medium",
        lambda d: d["description_length"] < 300,
        _description,
        lambda r: (
            f"Write a fuller description (now {int(r['description_length'])} characters,"
            " aim for 300 or more)"
        ),
    ),
)


def compute_actions(model: DaysModel, lot: pd.DataFrame, best_store: pd.Series) -> pd.DataFrame:
    """One row per (car, action) with the predicted days saved. Sorted by car then impact."""
    base = model.predict_days(lot)
    base_s = pd.Series(base, index=lot.index)
    rows: list[dict[str, object]] = []
    for spec in ACTIONS:
        mask = spec.applies(lot).to_numpy(dtype=bool)
        if not mask.any():
            continue
        subset = lot.loc[mask]
        after = model.predict_days(recompute_derived(spec.apply(subset)))
        for (idx, row), new in zip(subset.iterrows(), after, strict=True):
            rows.append(
                {
                    "idx": idx,
                    "vin": row["vin"],
                    "key": spec.key,
                    "factor": spec.factor,
                    "effort": spec.effort,
                    "title": spec.title(row),
                    "days_saved": round(max(0.0, float(base_s[idx] - new)), 1),
                }
            )

    move = (best_store != lot["store_id"]).to_numpy()
    if move.any():
        moved = lot.loc[move].copy()
        moved["store_id"] = best_store[move].to_numpy()
        after = model.predict_days(recompute_derived(moved))
        for (idx, row), new in zip(lot.loc[move].iterrows(), after, strict=True):
            saved = float(base_s[idx] - new)
            if saved >= 3:
                target = str(best_store[idx])
                rows.append(
                    {
                        "idx": idx,
                        "vin": row["vin"],
                        "key": "store_transfer",
                        "factor": "store",
                        "effort": "high",
                        "title": f"Consider transferring to {STORES[target]} ({target}), where "
                        "similar cars sell faster",
                        "days_saved": round(saved, 1),
                    }
                )

    actions = pd.DataFrame(
        rows, columns=["idx", "vin", "key", "factor", "effort", "title", "days_saved"]
    )
    actions["effort_rank"] = actions["effort"].map(EFFORT_RANK)
    actions["priority"] = np.round(actions["days_saved"] / actions["effort_rank"], 2)
    return actions.sort_values(["vin", "days_saved"], ascending=[True, False]).reset_index(
        drop=True
    )
