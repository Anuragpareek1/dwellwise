"""Price position against comparable cars (requirement R6).

Price position is used only to *explain*. DwellWise never turns it into a price suggestion.

Comparables are time-aware: only cars listed within ``window_days`` of the subject count, so a
car is compared with the market it was actually listed into.

Two positions are computed:
- ``price_percentile``: the share of comparable cars listed below this one (raw, easy to check).
- ``price_percentile_adj``: the same share *like for like*, after allowing for mileage and age
  inside the comparable set (a small least-squares fit of log price on age and mileage, used
  only to rank residuals). Comparables span up to 25,000 miles and 2 model years, so the raw
  percentile mostly measures mileage; the adjusted one measures how the price sits for a car of
  this exact mileage and age. Neither is ever turned into a price.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd

LEVEL_LABELS = {
    "model": "same model, year within 2, mileage within 25,000",
    "make_body": "same make and body type, year within 2",
    "body": "same body type, year within 2",
}


@dataclass(frozen=True)
class ComparableRule:
    window_days: int = 90
    min_count: int = 5
    year_band: int = 2
    mileage_band: float = 25000


def _masks(df: pd.DataFrame, i: int, rule: ComparableRule) -> dict[str, np.ndarray]:
    year = df["year"].to_numpy()
    days = df["_day"].to_numpy()
    base = (np.abs(days - days[i]) <= rule.window_days) & (np.abs(year - year[i]) <= rule.year_band)
    base[i] = False
    same_body = df["body_type"].to_numpy() == df["body_type"].iat[i]
    same_make = df["make"].to_numpy() == df["make"].iat[i]
    same_model = df["make_model"].to_numpy() == df["make_model"].iat[i]
    near_miles = np.abs(df["mileage"].to_numpy() - df["mileage"].iat[i]) <= rule.mileage_band
    return {
        "model": base & same_model & near_miles,
        "make_body": base & same_make & same_body,
        "body": base & same_body,
    }


def _pick(masks: dict[str, np.ndarray], rule: ComparableRule) -> tuple[str, np.ndarray]:
    for level in ("model", "make_body", "body"):
        if int(masks[level].sum()) >= rule.min_count:
            return level, masks[level]
    return "body", masks["body"]


MIN_FOR_ADJUSTMENT = 8


def _prepare(frame: pd.DataFrame) -> pd.DataFrame:
    df = frame.reset_index(drop=True).copy()
    df["_day"] = (df["date_listed"] - pd.Timestamp("2000-01-01")).dt.days
    if "age_years" not in df:
        df["age_years"] = (df["date_listed"].dt.year - df["year"]).clip(lower=0)
    return df


def _adjusted_percentile(
    log_price: np.ndarray, age: np.ndarray, miles: np.ndarray, comp: np.ndarray, i: int
) -> float | None:
    """Percentile of this car's price residual among its comparables' residuals."""
    if comp.size < MIN_FOR_ADJUSTMENT:
        return None
    design = np.column_stack([np.ones(comp.size), age[comp], miles[comp] / 1e4])
    beta, *_ = np.linalg.lstsq(design, log_price[comp], rcond=None)
    resid = log_price[comp] - design @ beta
    own = log_price[i] - np.array([1.0, age[i], miles[i] / 1e4]) @ beta
    return float(100 * ((resid < own).sum() + 0.5 * (resid == own).sum()) / comp.size)


def price_position(frame: pd.DataFrame, rule: ComparableRule | None = None) -> pd.DataFrame:
    """Percentile among comparables, percent vs their median, count and fallback level."""
    rule = rule or ComparableRule()
    df = _prepare(frame)
    prices = df["list_price"].to_numpy(dtype=float)
    log_price = np.log(prices)
    age = df["age_years"].to_numpy(dtype=float)
    miles = df["mileage"].to_numpy(dtype=float)
    out = np.zeros((len(df), 4))
    levels: list[str] = []
    for i in range(len(df)):
        level, mask = _pick(_masks(df, i, rule), rule)
        idx = np.flatnonzero(mask)
        comp = prices[idx]
        levels.append(level)
        if comp.size == 0:
            out[i] = (50.0, 50.0, 0.0, 0)
            continue
        pct = 100 * ((comp < prices[i]).sum() + 0.5 * (comp == prices[i]).sum()) / comp.size
        adj = _adjusted_percentile(log_price, age, miles, idx, i)
        out[i] = (
            pct,
            pct if adj is None else adj,
            100 * (prices[i] / float(np.median(comp)) - 1),
            comp.size,
        )
    return pd.DataFrame(
        {
            "price_percentile": np.round(out[:, 0], 1),
            "price_percentile_adj": np.round(out[:, 1], 1),
            "price_vs_median_pct": np.round(out[:, 2], 1),
            "comps_count": out[:, 3].astype(int),
            "comps_level": levels,
        },
        index=frame.index,
    )


def comparables(
    frame: pd.DataFrame, vin: str, rule: ComparableRule | None = None
) -> tuple[str, pd.DataFrame]:
    """The comparable cars behind one car's price position (the evidence, requirement R11)."""
    rule = rule or ComparableRule()
    df = _prepare(frame)
    idx = df.index[df["vin"] == vin]
    if len(idx) == 0:
        raise KeyError(vin)
    level, mask = _pick(_masks(df, int(idx[0]), rule), rule)
    return level, frame.reset_index(drop=True).loc[mask]
