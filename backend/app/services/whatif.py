"""What-if simulator (requirement R14). Price is not a lever."""

from __future__ import annotations

from typing import Any

import pandas as pd

from app.data.catalog import STORES
from app.features.build import recompute_derived
from app.ml.predict import DaysModel
from app.schemas import WhatIfRequest, WhatIfResponse
from app.services.fixes import LISTING_FIELDS

FIELD_COLUMNS = {
    "trim": "has_trim",
    "service_history": "has_service_history",
    "history_report": "has_history_report",
    "colors": "has_colors",
}
assert set(FIELD_COLUMNS.values()) == set(LISTING_FIELDS)


def apply_changes(row: pd.DataFrame, req: WhatIfRequest) -> pd.DataFrame:
    df = row.copy()
    if req.add_photos:
        df["photo_count"] = df["photo_count"] + req.add_photos
    if req.reshoot_photos:
        df["share_dark"] = 0.0
        df["share_blurry"] = 0.0
    for angle in req.add_angles:
        df[f"angle_{angle}"] = True
    if req.description_length is not None:
        df["description_length"] = req.description_length
    if req.features_count is not None:
        df["features_count"] = req.features_count
    for name in req.add_fields:
        df[FIELD_COLUMNS[name]] = True
    if req.store_id is not None:
        df["store_id"] = req.store_id
    return recompute_derived(df)


def simulate(
    model: DaysModel, row: pd.DataFrame, car: dict[str, Any], req: WhatIfRequest
) -> WhatIfResponse:
    if req.store_id is not None and req.store_id not in STORES:
        raise ValueError(f"Unknown store {req.store_id}")
    after_row = apply_changes(row, req)
    before = float(model.predict_days(row)[0])
    after = float(model.predict_days(after_row)[0])
    return WhatIfResponse(
        vin=str(car["vin"]),
        before_days=round(before, 1),
        after_days=round(after, 1),
        days_saved=round(before - after, 1),
        expected_days=round(float(car["expected_days"]), 1),
        before_photo_score=float(row["photo_score"].iat[0]),
        after_photo_score=float(after_row["photo_score"].iat[0]),
        before_completeness=float(row["completeness_score"].iat[0]),
        after_completeness=float(after_row["completeness_score"].iat[0]),
        note="Predicted days to sell for this listing from its listing date. Price is not a lever.",
    )
