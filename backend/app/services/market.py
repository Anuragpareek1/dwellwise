"""Real-market context for any car, from the Kaggle "US Used Cars" sample (CarGurus, 2020-09-09).

Every row in that data was still for sale on the snapshot date, so ``days_listed`` means days
listed so far, never days to sell. It is reported as that. Price is reported as a *position*
among similar listings and never turned into a suggestion.
"""

from __future__ import annotations

from functools import lru_cache
from itertools import pairwise
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

SNAPSHOT = "2020-09-09"
SOURCE = "Kaggle US Used Cars (CarGurus listings, snapshot 2020-09-09)"


@lru_cache(maxsize=1)
def _listings(path: str) -> pd.DataFrame:
    df = pd.read_csv(
        path,
        usecols=[
            "vin",
            "make_name",
            "model_name",
            "make_model",
            "year",
            "mileage",
            "price",
            "body",
            "city",
            "sp_name",
            "daysonmarket",
            "listed_date",
            "description_length",
            "options_count",
            "trim_name",
            "exterior_color",
            "has_accidents",
            "main_picture_url",
        ],
        low_memory=False,
    )
    df["make_model_key"] = df["make_model"].str.lower()
    return df


def available(kaggle_dir: Path) -> bool:
    return (kaggle_dir / "listings.csv.gz").exists()


def _q(s: pd.Series, q: float) -> float | None:
    return None if s.empty else round(float(s.quantile(q)), 1)


def market_context(
    kaggle_dir: Path,
    make_model: str,
    year: int | None,
    mileage: float | None,
    price: float | None,
) -> dict[str, Any]:
    df = _listings(str(kaggle_dir / "listings.csv.gz"))
    same = df.loc[df["make_model_key"] == make_model.lower()]
    level = "model"
    comps = same
    if year is not None:
        comps = comps.loc[(comps["year"] - year).abs() <= 2]
    if mileage is not None:
        near = comps.loc[(comps["mileage"] - mileage).abs() <= 25_000]
        if len(near) >= 10:
            comps, level = near, "model_mileage"
    if len(comps) < 10 and len(same):
        comps, level = same, "model_any_year"

    days = comps["daysonmarket"].dropna()
    prices = comps["price"].dropna()
    position = None
    if price is not None and len(prices) >= 5:
        position = round(100 * float((prices < price).mean()), 1)

    # Listing habits of the quickest quarter vs the rest (days listed so far, not days to sell).
    quick = (
        comps.loc[comps["daysonmarket"] <= days.quantile(0.25)]
        if len(days) >= 20
        else comps.iloc[0:0]
    )
    slow = (
        comps.loc[comps["daysonmarket"] >= days.quantile(0.75)]
        if len(days) >= 20
        else comps.iloc[0:0]
    )

    def habits(g: pd.DataFrame) -> dict[str, Any] | None:
        if g.empty:
            return None
        return {
            "description_length": round(float(g["description_length"].median()), 0),
            "options_count": round(float(g["options_count"].median()), 0),
            "share_with_trim": round(float(g["trim_name"].notna().mean()), 3),
            "days_listed_median": round(float(g["daysonmarket"].median()), 1),
        }

    sample = comps.sort_values("daysonmarket").head(8)
    hist_edges = [0, 15, 30, 45, 60, 90, 120, 180, 365, 100_000]
    hist = [
        {
            "label": f"{lo}+" if hi == 100_000 else f"{lo}-{hi}",
            "count": int(((days >= lo) & (days < hi)).sum()),
        }
        for lo, hi in pairwise(hist_edges)
    ]
    return {
        "source": SOURCE,
        "snapshot": SNAPSHOT,
        "make_model": make_model,
        "found": len(same),
        "comparables": len(comps),
        "level": level,
        "days_listed": {
            "median": _q(days, 0.5),
            "p25": _q(days, 0.25),
            "p75": _q(days, 0.75),
            "histogram": hist,
        },
        "price_position_pct": position,
        "price_range": {"p10": _q(prices, 0.1), "p50": _q(prices, 0.5), "p90": _q(prices, 0.9)},
        "mileage_median": _q(comps["mileage"].dropna(), 0.5),
        "quick_listings": habits(quick),
        "slow_listings": habits(slow),
        "examples": [
            {
                "title": f"{int(r.year)} {r.make_name} {r.model_name}"
                + (f" {r.trim_name}" if isinstance(r.trim_name, str) else ""),
                "city": r.city,
                "dealer": r.sp_name,
                "mileage": None if pd.isna(r.mileage) else int(r.mileage),
                "price": None if pd.isna(r.price) else int(r.price),
                "days_listed": int(r.daysonmarket),
                "colour": r.exterior_color if isinstance(r.exterior_color, str) else None,
                "picture": r.main_picture_url if isinstance(r.main_picture_url, str) else None,
            }
            for r in sample.itertuples()
        ],
        "note": "Days listed so far on the snapshot date; this data has no sale dates. Price is"
        " shown as a position among similar listings, never as a suggestion.",
    }


def market_positions(frame: pd.DataFrame, kaggle_dir: Path, window_days: int = 90) -> pd.DataFrame:
    """Price position of real (Kaggle) cars among real comparables from the Kaggle sample.

    Same rule as the sample data: listed within ``window_days``, same model with year within 2
    and mileage within 25,000, falling back to same make and body, then same body. Returns the
    same columns as ``price_position`` for the rows whose ``source`` is "kaggle".
    """
    from app.features.price_position import MIN_FOR_ADJUSTMENT, _adjusted_percentile

    real = frame.loc[frame["source"] == "kaggle"]
    if real.empty or not available(kaggle_dir):
        return pd.DataFrame()
    mk = _listings(str(kaggle_dir / "listings.csv.gz")).dropna(
        subset=["price", "mileage", "year", "listed_date"]
    )
    mk = mk.loc[mk["price"] > 0]
    day = (pd.to_datetime(mk["listed_date"]) - pd.Timestamp("2000-01-01")).dt.days.to_numpy()
    price, year = mk["price"].to_numpy(float), mk["year"].to_numpy(float)
    miles, vin = mk["mileage"].to_numpy(float), mk["vin"].astype(str).to_numpy()
    model_key, make = mk["make_model_key"].to_numpy(), mk["make_name"].to_numpy()
    body = mk["body"].to_numpy()
    rows = []
    for idx, car in real.iterrows():
        d = (car["date_listed"] - pd.Timestamp("2000-01-01")).days
        base = (np.abs(day - d) <= window_days) & (np.abs(year - car["year"]) <= 2)
        base &= vin != str(car["vin"])
        same_body = body == car["body_type"]
        masks = {
            "model": base
            & (model_key == f"{car['make']} {car['model']}".lower())
            & (np.abs(miles - car["mileage"]) <= 25_000),
            "make_body": base & (make == car["make"]) & same_body,
            "body": base & same_body,
        }
        level = next((k for k, m in masks.items() if m.sum() >= 5), "body")
        comp = np.flatnonzero(masks[level])
        p = float(car["list_price"])
        if comp.size == 0:
            rows.append((idx, 50.0, 50.0, 0.0, 0, level))
            continue
        cp = price[comp]
        pct = 100 * ((cp < p).sum() + 0.5 * (cp == p).sum()) / comp.size
        adj = None
        if comp.size >= MIN_FOR_ADJUSTMENT:
            lp = np.log(np.append(price[comp], p))
            ages = np.append(day[comp] / 365.25 + 2000 - year[comp] - 0.5, car["age_years"])
            ml = np.append(miles[comp], car["mileage"])
            adj = _adjusted_percentile(lp, ages, ml, np.arange(comp.size), comp.size)
        rows.append(
            (idx, pct, pct if adj is None else adj, 100 * (p / np.median(cp) - 1), comp.size, level)
        )
    out = pd.DataFrame(
        rows,
        columns=[
            "idx",
            "price_percentile",
            "price_percentile_adj",
            "price_vs_median_pct",
            "comps_count",
            "comps_level",
        ],
    ).set_index("idx")
    return out.round({"price_percentile": 1, "price_percentile_adj": 1, "price_vs_median_pct": 1})
