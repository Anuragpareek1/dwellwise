"""Evidence that the fixes matter: sold cars that met the listing standard vs those that did not.

This is observational, not a controlled experiment. To keep the comparison fair, cars are
compared only with the same model at the same store, and each group's difference is weighted by
how many cars it can pair up. Price is not part of the standard and is never compared.
"""

from __future__ import annotations

from itertools import pairwise
from typing import Any

import numpy as np
import pandas as pd

PHOTO_STANDARD = 70.0
LISTING_STANDARD = 70.0
MIN_GROUP = 3


def _matched(sold: pd.DataFrame, met: pd.Series) -> dict[str, Any]:
    """Median days to sell for met vs not met, within model x store strata."""
    df = sold.assign(_met=met.to_numpy())
    rows = []
    for _, g in df.groupby(["make_model", "store_id"], observed=True):
        a = g.loc[g["_met"], "days_to_sell"]
        b = g.loc[~g["_met"], "days_to_sell"]
        if len(a) >= MIN_GROUP and len(b) >= MIN_GROUP:
            rows.append((float(a.median()), float(b.median()), min(len(a), len(b))))
    met_n = int(df["_met"].sum())
    out: dict[str, Any] = {
        "met_count": met_n,
        "not_met_count": int(len(df) - met_n),
        "met_median_days": round(float(df.loc[df["_met"], "days_to_sell"].median()), 1)
        if met_n
        else None,
        "not_met_median_days": round(float(df.loc[~df["_met"], "days_to_sell"].median()), 1)
        if met_n < len(df)
        else None,
        "matched_groups": len(rows),
        "matched_days_faster": None,
        "matched_pct_faster": None,
    }
    if rows:
        arr = np.array(rows)
        w = arr[:, 2]
        met_m = float(np.average(arr[:, 0], weights=w))
        not_m = float(np.average(arr[:, 1], weights=w))
        out["matched_days_faster"] = round(not_m - met_m, 1)
        out["matched_pct_faster"] = round(100 * (not_m - met_m) / not_m, 1) if not_m else None
    return out


def impact(features: pd.DataFrame) -> dict[str, Any]:
    sold = features.loc[features["sold"].astype(bool) & features["days_to_sell"].notna()].copy()
    sold["days_to_sell"] = sold["days_to_sell"].astype(float)
    photos_ok = sold["photo_score"] >= PHOTO_STANDARD
    listing_ok = sold["completeness_score"] >= LISTING_STANDARD
    both = photos_ok & listing_ok

    # Days-to-sell distribution for the two groups, in 10-day bands.
    edges = [0, 20, 30, 40, 50, 60, 75, 90, 120, 10_000]
    bands = []
    for lo, hi in pairwise(edges):
        in_band = (sold["days_to_sell"] >= lo) & (sold["days_to_sell"] < hi)
        bands.append(
            {
                "label": f"{lo}+" if hi == 10_000 else f"{lo}-{hi}",
                "met_pct": round(100 * float((in_band & both).sum()) / max(1, int(both.sum())), 1),
                "not_met_pct": round(
                    100 * float((in_band & ~both).sum()) / max(1, int((~both).sum())), 1
                ),
            }
        )

    by_body = []
    for body, g in sold.groupby("body_type", observed=True):
        m = _matched(g, both.loc[g.index])
        by_body.append({"body_type": str(body), **m})

    by_store = []
    for store, g in sold.groupby("store_id", observed=True):
        m = _matched(g, both.loc[g.index])
        by_store.append({"store_id": str(store), **m})

    return {
        "sold_cars": len(sold),
        "period": [
            sold["date_listed"].min().date().isoformat(),
            sold["date_listed"].max().date().isoformat(),
        ],
        "standard": {"photo_score": PHOTO_STANDARD, "completeness_score": LISTING_STANDARD},
        "overall": _matched(sold, both),
        "photos_only": _matched(sold, photos_ok),
        "listing_only": _matched(sold, listing_ok),
        "distribution": bands,
        "by_body": by_body,
        "by_store": by_store,
        "synthetic": bool(
            features.loc[features["sold"].astype(bool), "is_synthetic"].astype(bool).all()
        ),
        "note": "Observational: sold cars whose listing met the standard against those that did"
        " not, compared within the same model and store. Not a controlled experiment.",
    }
