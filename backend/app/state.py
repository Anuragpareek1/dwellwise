"""Load data and model once, precompute every result, serve from memory (requirement R17).

Startup is a few seconds on a laptop. Nothing here needs the network, so the demo runs offline.
"""

from __future__ import annotations

import hashlib
import logging
import time
from dataclasses import dataclass, field
from typing import Any

import numpy as np
import pandas as pd

from app.config import Settings, get_settings
from app.data.generate import write_seed
from app.data.loader import load_csv
from app.features.build import FACTORS, build_features
from app.ml.explain import explain
from app.ml.predict import DaysModel
from app.ml.train import train
from app.services.anomaly import Status, aging_line, at_risk, classify_frame
from app.services.fixes import compute_actions
from app.services.narrative import ranked_causes

log = logging.getLogger("dwellwise")
GT_COLUMNS = {
    "photos": "gt_photo_mult",
    "listing": "gt_listing_mult",
    "price": "gt_price_mult",
    "store": "gt_store_mult",
}


def survival(model_mu: np.ndarray, sigma: float, days: np.ndarray) -> np.ndarray:
    """Chance of still being unsold after ``days`` for log-normal predictions ``model_mu``."""
    from app.ml.predict import _normal_sf

    z = (np.log1p(np.asarray(days, dtype=float)) - model_mu) / sigma
    return _normal_sf(z)


def outlook(lot: pd.DataFrame, sigma: float, horizon: int, column: str) -> float:
    """Expected number of cars not aging today that will be aging within ``horizon`` days.

    For each car: the chance it is still unsold when it reaches its aging line, given it is
    unsold today. Uses ``column`` (as_listed_days or fixed_days) as the prediction.
    """
    cars = lot.loc[(lot["status"] != Status.AGING) & (lot["days_to_aging"] <= horizon)]
    if cars.empty:
        return 0.0
    mu = np.log1p(cars[column].to_numpy(dtype=float))
    now = survival(mu, sigma, cars["days_on_lot"].to_numpy(dtype=float))
    later = survival(mu, sigma, cars["aging_line_days"].to_numpy(dtype=float))
    return float(np.sum(np.divide(later, now, out=np.zeros_like(later), where=now > 1e-9)))


@dataclass
class AppState:
    settings: Settings
    features: pd.DataFrame  # every listing, sold or not, with features
    lot: pd.DataFrame  # cars on the lot with predictions, explanations and status
    shap_groups: pd.DataFrame
    actions: pd.DataFrame
    model: DaysModel
    warnings: list[str] = field(default_factory=list)
    timings: dict[str, float] = field(default_factory=dict)

    def car(self, vin: str) -> dict[str, Any]:
        rows = self.lot.loc[self.lot["vin"] == vin]
        if rows.empty:
            raise KeyError(vin)
        return rows.iloc[0].to_dict()

    def car_frame(self, vin: str) -> pd.DataFrame:
        rows = self.lot.loc[self.lot["vin"] == vin]
        if rows.empty:
            raise KeyError(vin)
        return rows


# Bump when training code or saved metrics change, so old saved models are retrained.
MODEL_VERSION = "2"


def _fingerprint(features: pd.DataFrame, settings: Settings) -> str:
    key = (
        f"{MODEL_VERSION}|{len(features)}|{features['vin'].iloc[0]}|{features['vin'].iloc[-1]}|"
        f"{features['days_on_lot'].sum()}|{settings.as_of_date}|{settings.maturity_days}"
    )
    return hashlib.sha256(key.encode()).hexdigest()[:16]


def _model(features: pd.DataFrame, settings: Settings) -> DaysModel:
    fp = _fingerprint(features, settings)
    try:
        model = DaysModel.load(settings.model_dir)
        if model.metrics.get("data_fingerprint") == fp:
            return model
        log.info("Saved model is for different data; retraining.")
    except (FileNotFoundError, ValueError, KeyError):
        log.info("No usable saved model; training.")
    model = train(features)
    model.metrics["data_fingerprint"] = fp
    model.save(settings.model_dir)
    return model


def _fidelity(lot: pd.DataFrame) -> dict[str, Any]:
    """How often the top explained cause matches the hidden ground truth (synthetic data only)."""
    flagged = (
        lot.loc[(lot["status"] != Status.ON_TRACK) & lot["gt_photo_mult"].notna()]
        if "gt_photo_mult" in lot
        else lot.iloc[0:0]
    )
    if flagged.empty:
        return {"available": False}
    truth = np.log(flagged[[GT_COLUMNS[f] for f in FACTORS]].astype(float).to_numpy())
    model_c = flagged[[f"contrib_{f}" for f in FACTORS]].to_numpy()
    true_top = truth.argmax(axis=1)
    top1 = float((model_c.argmax(axis=1) == true_top).mean())
    top2 = float(
        np.mean([t in np.argsort(-row)[:2] for t, row in zip(true_top, model_c, strict=True)])
    )
    model_top = model_c.argmax(axis=1)
    confusion = [
        [int(((true_top == i) & (model_top == j)).sum()) for j in range(len(FACTORS))]
        for i in range(len(FACTORS))
    ]
    return {
        "available": True,
        "cars": len(flagged),
        "labels": list(FACTORS),
        "confusion": confusion,
        "top1_agreement": round(top1, 3),
        "top2_agreement": round(top2, 3),
        "note": "Share of flagged cars whose largest explained cause matches the hidden rule"
        " that generated the data.",
    }


def build_state(settings: Settings | None = None) -> AppState:
    settings = settings or get_settings()
    t0 = time.perf_counter()
    timings: dict[str, float] = {}
    if not settings.data_path.exists():
        write_seed(settings.data_path)
    loaded = load_csv(settings.data_path)
    features = build_features(loaded.frame)
    if "source" in features and (features["source"] == "kaggle").any():
        # Real listings are placed among real Kaggle comparables, never sample cars.
        from app.services.market import market_positions

        pos = market_positions(features, settings.kaggle_dir, settings.comparables_window_days)
        if not pos.empty:
            features.loc[pos.index, pos.columns] = pos
    timings["features_s"] = time.perf_counter() - t0

    model = _model(features, settings)
    timings["model_s"] = time.perf_counter() - t0 - timings["features_s"]

    lot = features.loc[~features["sold"].astype(bool)].copy()
    expl = explain(model, lot)
    lot = lot.join(expl.frame)
    lot["unexplained_days"] = lot["days_on_lot"] - lot["as_listed_days"]
    lot["gap_days"] = lot["days_on_lot"] - lot["expected_days"]
    lot["status"] = classify_frame(lot["days_on_lot"], lot["expected_days"], settings)
    line = aging_line(lot["expected_days"], settings)
    lot["aging_risk_pct"] = np.round(100 * model.exceedance(lot, line.to_numpy()), 1)
    lot["at_risk"] = at_risk(lot["aging_risk_pct"], lot["status"], settings)
    lot["exceedance_pct"] = np.round(100 * model.exceedance(lot, lot["days_on_lot"].to_numpy()), 1)
    lo, hi = model.interval(lot)
    lot["interval_lo"], lot["interval_hi"] = np.round(lo, 1), np.round(hi, 1)
    lot["days_recoverable"] = np.round(lot["non_price_days"].clip(lower=0), 1)
    # The same car after the quick photo and listing fixes, at its current store.
    lot["fixed_days"] = lot["as_listed_days"] - lot["non_price_days"].clip(lower=0)
    lot["aging_line_days"] = np.round(line, 1)
    lot["days_to_aging"] = np.round(line - lot["days_on_lot"], 1)
    lot["top_cause"] = [
        (causes[0][0] if (causes := ranked_causes(row)) else None) for row in lot.to_dict("records")
    ]
    lot = lot.sort_values(["gap_days"], ascending=False)
    actions = compute_actions(model, lot, lot["best_store"])
    model.metrics["fidelity"] = _fidelity(lot)
    timings["explain_s"] = time.perf_counter() - t0 - timings["features_s"] - timings["model_s"]
    timings["total_s"] = time.perf_counter() - t0
    log.info("DwellWise ready: %d cars on the lot in %.1fs", len(lot), timings["total_s"])
    return AppState(
        settings,
        features,
        lot,
        expl.shap_groups,
        actions,
        model,
        loaded.warnings,
        {k: round(v, 2) for k, v in timings.items()},
    )
