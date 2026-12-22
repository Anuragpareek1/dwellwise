"""Synthetic demo data for DwellWise (requirement R13).

No public dataset has days on lot together with photo quality and listing completeness, so the
demo lot is generated from documented rules plus noise. The rules deliberately use *raw*
attributes (photo count with diminishing returns, a missing interior shot, a hidden fair value)
in shapes that differ from the scores the model sees, so recovering them is not circular.

The hidden ground-truth multipliers are kept in ``gt_*`` columns. They are never model features;
they exist only so the Model page can report how often the explanation finds the true cause.

Run: ``python -m app.data.generate``
"""

from __future__ import annotations

import math
from datetime import date, timedelta
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from app.config import get_settings
from app.data.catalog import ANGLES, MODELS, SEASON_FACTOR, STORE_FACTOR, STORES

VIN_ALPHABET = "ABCDEFGHJKLMNPRSTUVWXYZ0123456789"
HISTORY_DAYS = 720


def _vin(rng: np.random.Generator, prefix: str) -> str:
    body = "".join(rng.choice(list(VIN_ALPHABET), size=17 - len(prefix)))
    return prefix + body


def photo_multiplier(
    photo_count: float, share_dark: float, share_blurry: float, has_interior: bool, angles: int
) -> float:
    """Ground-truth slowdown from photos. Diminishing returns on count."""
    missing_other = max(0, 5 - (angles - int(has_interior)))
    return (
        (1 + 0.6 * math.exp(-photo_count / 8))
        * (1 + 0.35 * share_dark)
        * (1 + 0.30 * share_blurry)
        * (1.0 if has_interior else 1.12)
        * (1 + 0.03 * missing_other)
    )


def listing_multiplier(
    description_length: float,
    features_count: float,
    has_trim: bool,
    has_service_history: bool,
    has_history_report: bool,
    has_colors: bool,
) -> float:
    """Ground-truth slowdown from a thin listing."""
    return (
        (1 + 0.25 * math.exp(-description_length / 200))
        * (1 + 0.15 * (not has_service_history))
        * (1 + 0.12 * (not has_history_report))
        * (1 + 0.02 * max(0.0, 8 - features_count))
        * (1 + 0.05 * (not has_trim))
        * (1 + 0.04 * (not has_colors))
    )


def price_multiplier(premium: float) -> float:
    """Ground-truth effect of the list price against the hidden fair value."""
    if premium > 0.02:
        return 1 + 2.2 * (premium - 0.02)
    if premium < -0.02:
        return max(0.85, 1 - 0.8 * (-premium - 0.02))
    return 1.0


def _fair_value(base_price: float, age: float, mileage: float, t_days: int) -> float:
    drift = 1 - 0.05 * (t_days / HISTORY_DAYS)  # used prices drift down over the two years
    seasonal = 1 + 0.03 * math.sin(2 * math.pi * t_days / 365)
    mileage_factor = max(0.35, 1 - 0.0000025 * mileage)
    return base_price * (0.86**age) * mileage_factor * drift * seasonal


def _one_car(
    rng: np.random.Generator, listed: date, start: date, as_of: date, store: str | None = None
) -> dict[str, object]:
    vm = MODELS[int(rng.integers(len(MODELS)))]
    store_id = store or str(rng.choice(list(STORES)))
    age_years = int(rng.choice(np.arange(1, 11), p=_age_weights()))
    year = listed.year - age_years
    age = age_years + listed.timetuple().tm_yday / 365 - 0.5
    mileage = float(max(1000, round(max(age, 0.3) * rng.normal(12500, 3000) + rng.normal(0, 4000))))

    t_days = (listed - start).days
    fair = _fair_value(vm.base_price, age, mileage, t_days)
    premium = float(rng.normal(0.12, 0.05)) if rng.random() < 0.15 else float(rng.normal(0.0, 0.06))
    list_price = float(round(fair * (1 + premium) / 100) * 100)

    effort = float(rng.beta(2.2, 1.4))  # how much care went into the listing
    mix = rng.random()
    if mix < 0.10:
        photo_count = int(rng.integers(0, 6))
    elif mix < 0.40:
        photo_count = int(np.clip(rng.normal(12, 5), 1, 45))
    else:
        photo_count = int(np.clip(rng.normal(26, 6), 1, 45))
    share_dark = float(np.clip(rng.beta(1.2, 8) + (0.3 if rng.random() < 0.12 else 0), 0, 1))
    share_blurry = float(np.clip(rng.beta(1.2, 9) + (0.25 if rng.random() < 0.10 else 0), 0, 1))
    if photo_count == 0:
        share_dark = share_blurry = 0.0
    angle_flags: dict[str, bool] = {}
    for angle in ANGLES:
        angle_p = {"front": 0.97, "side": 0.92, "rear": 0.88, "interior": 0.7, "dashboard": 0.6}
        p = angle_p.get(angle, 0.5) * (0.6 + 0.4 * effort) * min(1.0, photo_count / 10)
        angle_flags[f"angle_{angle}"] = bool(photo_count > 0 and rng.random() < p)
    n_angles = sum(angle_flags.values())

    description_length = int(
        np.clip(rng.normal(550, 150) if rng.random() < effort else rng.normal(120, 80), 0, 1500)
    )
    features_count = int(rng.poisson(3 + 9 * effort))
    has_trim = bool(rng.random() < 0.5 + 0.45 * effort)
    has_service_history = bool(rng.random() < 0.3 + 0.6 * effort)
    has_history_report = bool(rng.random() < 0.4 + 0.55 * effort)
    has_colors = bool(rng.random() < 0.6 + 0.38 * effort)

    gt_photo = photo_multiplier(
        photo_count, share_dark, share_blurry, angle_flags["angle_interior"], n_angles
    )
    gt_listing = listing_multiplier(
        description_length,
        features_count,
        has_trim,
        has_service_history,
        has_history_report,
        has_colors,
    )
    gt_price = price_multiplier(premium)
    gt_store = STORE_FACTOR[store_id][vm.body_type]
    typical_store = sum(STORE_FACTOR[s][vm.body_type] for s in STORES) / len(STORES)
    base = 0.7 * vm.base_days * (1 + 0.02 * age) * (1 + 0.15 * max(0.0, (mileage - 90000) / 60000))
    days = (
        base
        * gt_photo
        * gt_listing
        * gt_price
        * gt_store
        * SEASON_FACTOR[listed.month]
        * float(rng.lognormal(0, 0.18))
    )
    days_to_sell = max(1, round(days))
    sold_on = listed + timedelta(days=days_to_sell)
    sold = sold_on <= as_of

    return {
        "vin": _vin(rng, "DW"),
        "store_id": store_id,
        "make": vm.make,
        "model": vm.model,
        "make_model": vm.make_model,
        "body_type": vm.body_type,
        "year": year,
        "mileage": mileage,
        "segment_popularity": vm.popularity,
        "list_price": list_price,
        "date_listed": listed.isoformat(),
        "photo_count": photo_count,
        "share_dark": round(share_dark, 3),
        "share_blurry": round(share_blurry, 3),
        **angle_flags,
        "description_length": description_length,
        "has_trim": has_trim,
        "features_count": features_count,
        "has_service_history": has_service_history,
        "has_history_report": has_history_report,
        "has_colors": has_colors,
        "days_to_sell": days_to_sell if sold else None,
        "days_on_lot": days_to_sell if sold else (as_of - listed).days,
        "sold": sold,
        "is_synthetic": True,
        # Hidden ground truth: never used as model features.
        "gt_photo_mult": round(gt_photo, 4),
        "gt_listing_mult": round(gt_listing, 4),
        "gt_price_mult": round(gt_price, 4),
        "gt_store_mult": round(gt_store / typical_store, 4),
        "gt_price_premium": round(premium, 4),
    }


def _age_weights() -> np.ndarray:
    w = np.array([1.4, 1.6, 1.6, 1.4, 1.2, 1.0, 0.8, 0.6, 0.45, 0.3])
    return w / w.sum()


SHOWCASE: tuple[dict[str, Any], ...] = (
    # Overpriced Camry with a half-finished listing: price position and listing lead.
    {
        "vin": "DWDEMO0000000CAMR",
        "make_model": "Toyota Camry",
        "store_id": "S2",
        "age": 4,
        "mileage": 51000,
        "premium": 0.20,
        "photo_count": 18,
        "share_dark": 0.05,
        "share_blurry": 0.05,
        "angles": ("front", "side", "rear", "interior"),
        "description_length": 140,
        "features_count": 5,
        "has_trim": True,
        "has_service_history": False,
        "has_history_report": False,
        "has_colors": True,
        "days_on_lot": 62,
    },
    # RAV4 listed with no photos at all.
    {
        "vin": "DWDEMO0000000RAV4",
        "make_model": "Toyota RAV4",
        "store_id": "S3",
        "age": 3,
        "mileage": 38000,
        "premium": 0.0,
        "photo_count": 0,
        "share_dark": 0.0,
        "share_blurry": 0.0,
        "angles": (),
        "description_length": 520,
        "features_count": 11,
        "has_trim": True,
        "has_service_history": True,
        "has_history_report": True,
        "has_colors": True,
        "days_on_lot": 52,
    },
    # Well-listed F-150 sitting at the store that moves trucks slowest.
    {
        "vin": "DWDEMO0000000F150",
        "make_model": "Ford F-150",
        "store_id": "S1",
        "age": 5,
        "mileage": 68000,
        "premium": -0.01,
        "photo_count": 30,
        "share_dark": 0.02,
        "share_blurry": 0.03,
        "angles": ANGLES,
        "description_length": 640,
        "features_count": 12,
        "has_trim": True,
        "has_service_history": True,
        "has_history_report": True,
        "has_colors": True,
        "days_on_lot": 58,
    },
)


def _showcase_rows(start: date, as_of: date) -> list[dict[str, object]]:
    rows: list[dict[str, object]] = []
    by_name = {m.make_model: m for m in MODELS}
    for spec in SHOWCASE:
        vm = by_name[str(spec["make_model"])]
        days_on_lot = int(spec["days_on_lot"])
        listed = as_of - timedelta(days=days_on_lot)
        age = float(spec["age"])
        mileage = float(spec["mileage"])
        fair = _fair_value(vm.base_price, age, mileage, (listed - start).days)
        premium = float(spec["premium"])
        angles = tuple(spec["angles"])
        flags = {f"angle_{a}": a in angles for a in ANGLES}
        rows.append(
            {
                "vin": spec["vin"],
                "store_id": spec["store_id"],
                "make": vm.make,
                "model": vm.model,
                "make_model": vm.make_model,
                "body_type": vm.body_type,
                "year": listed.year - int(age),
                "mileage": mileage,
                "segment_popularity": vm.popularity,
                "list_price": float(round(fair * (1 + premium) / 100) * 100),
                "date_listed": listed.isoformat(),
                "photo_count": spec["photo_count"],
                "share_dark": spec["share_dark"],
                "share_blurry": spec["share_blurry"],
                **flags,
                "description_length": spec["description_length"],
                "has_trim": spec["has_trim"],
                "features_count": spec["features_count"],
                "has_service_history": spec["has_service_history"],
                "has_history_report": spec["has_history_report"],
                "has_colors": spec["has_colors"],
                "days_to_sell": None,
                "days_on_lot": days_on_lot,
                "sold": False,
                "is_synthetic": True,
                "gt_photo_mult": None,
                "gt_listing_mult": None,
                "gt_price_mult": None,
                "gt_store_mult": None,
                "gt_price_premium": premium,
            }
        )
    return rows


def generate(
    n: int | None = None, seed: int | None = None, as_of: date | None = None
) -> pd.DataFrame:
    """Build the synthetic lot history. Deterministic for a given seed."""
    settings = get_settings()
    n = n or settings.seed_vehicle_count
    seed = settings.random_seed if seed is None else seed
    as_of = as_of or settings.as_of_date
    rng = np.random.default_rng(seed)
    start = as_of - timedelta(days=HISTORY_DAYS)

    offsets = np.sort(rng.integers(0, HISTORY_DAYS, size=n))
    rows = [_one_car(rng, start + timedelta(days=int(o)), start, as_of) for o in offsets]

    # Edge cases the loader must handle (blueprint 3.2).
    for i in range(6):  # relisted cars: an older copy of the same VIN
        src = dict(rows[-(i * 7 + 3)])
        src["date_listed"] = (
            date.fromisoformat(str(src["date_listed"])) - timedelta(days=40)
        ).isoformat()
        src["photo_count"] = 3
        rows.append(src)
    for i in range(4):  # rows missing price or mileage
        bad = dict(rows[i * 11])
        bad["vin"] = _vin(rng, "DWBAD")
        bad["list_price" if i % 2 == 0 else "mileage"] = None
        rows.append(bad)

    rows.extend(_showcase_rows(start, as_of))
    return pd.DataFrame(rows)


def write_seed(path: Path | None = None) -> Path:
    path = path or get_settings().data_path
    path.parent.mkdir(parents=True, exist_ok=True)
    generate().to_csv(path, index=False)
    return path


if __name__ == "__main__":
    out = write_seed()
    df = pd.read_csv(out)
    print(f"Wrote {len(df)} rows to {out}")
    print(f"On the lot: {int((~df['sold']).sum())}, sold: {int(df['sold'].sum())}")
    print(df.loc[df["sold"], "days_to_sell"].describe().round(1).to_string())
