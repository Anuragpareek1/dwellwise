"""Train the days-to-sell model (requirements R1 and R12).

- Target: log(1 + days_to_sell) for sold cars, converted back after predicting.
- Censoring: only *matured* listings (listed at least ``maturity_days`` before the as-of date)
  are used, so the newest data is not biased toward cars that happened to sell fast.
- Split: by listing date, oldest 80% train, newest 20% test. No future leakage.
- Baseline: median days to sell for the same vehicle model, from the training split.

Run: ``python -m app.ml.train``
"""

from __future__ import annotations

from datetime import timedelta
from typing import Any

import lightgbm as lgb
import numpy as np
import pandas as pd

from app.config import get_settings
from app.features.build import FEATURES, LEAKAGE_COLUMNS, SHAP_GROUPS, model_matrix
from app.ml.predict import Z_80, DaysModel

PARAMS: dict[str, Any] = {
    "objective": "regression",
    "learning_rate": 0.03,
    "num_leaves": 15,
    "min_data_in_leaf": 25,
    "feature_fraction": 0.85,
    "bagging_fraction": 0.85,
    "bagging_freq": 1,
    "lambda_l2": 1.0,
    "cat_smooth": 10,
    "seed": 42,
    "deterministic": True,
    "force_row_wise": True,
    "num_threads": 1,
    "verbose": -1,
}


def training_frame(features: pd.DataFrame) -> tuple[pd.DataFrame, dict[str, int]]:
    """Sold, matured listings in listing-date order, plus counts for the model card."""
    settings = get_settings()
    cutoff = pd.Timestamp(settings.as_of_date - timedelta(days=settings.maturity_days))
    matured = features["date_listed"] <= cutoff
    sold = features["sold"].astype(bool) & features["days_to_sell"].notna()
    counts = {
        "listings_total": len(features),
        "listings_recent_excluded": int((~matured).sum()),
        "matured_unsold_excluded": int((matured & ~sold).sum()),
    }
    return features.loc[matured & sold].sort_values("date_listed"), counts


def _fit(x: pd.DataFrame, y: np.ndarray, rounds: int) -> lgb.Booster:
    data = lgb.Dataset(x, label=y, free_raw_data=False)
    return lgb.train(PARAMS, data, num_boost_round=rounds)


def _errors(truth: np.ndarray, pred: np.ndarray) -> tuple[float, float]:
    err = np.abs(truth - pred)
    return float(err.mean()), float(np.median(err))


def train(features: pd.DataFrame) -> DaysModel:
    assert not (LEAKAGE_COLUMNS & set(FEATURES)), "outcome columns must never be features"
    settings = get_settings()
    data, counts = training_frame(features)
    n_test = round(len(data) * settings.test_share)
    train_df, test_df = data.iloc[:-n_test], data.iloc[-n_test:]
    y_train = np.log1p(train_df["days_to_sell"].to_numpy(dtype=float))
    truth = test_df["days_to_sell"].to_numpy(dtype=float)

    booster = _fit(model_matrix(train_df), y_train, settings.boosting_rounds)
    pred_log = np.asarray(booster.predict(model_matrix(test_df)), dtype=float)
    pred = np.expm1(pred_log)

    medians = train_df.groupby("make_model")["days_to_sell"].median()
    fallback = float(train_df["days_to_sell"].median())
    baseline = test_df["make_model"].map(medians).fillna(fallback).to_numpy(dtype=float)

    mae, med_ae = _errors(truth, pred)
    b_mae, b_med_ae = _errors(truth, baseline)
    resid = np.log1p(truth) - pred_log
    sigma = float(np.std(resid, ddof=1))
    lo, hi = np.expm1(pred_log - Z_80 * sigma), np.expm1(pred_log + Z_80 * sigma)
    ss_res = float((resid**2).sum())
    ss_tot = float(((np.log1p(truth) - np.log1p(truth).mean()) ** 2).sum())

    by_body = {
        body: round(float(np.abs(truth[m] - pred[m]).mean()), 1)
        for body in sorted(test_df["body_type"].unique())
        if (m := (test_df["body_type"] == body).to_numpy()).any()
    }
    gain = dict(zip(FEATURES, booster.feature_importance("gain"), strict=True))
    total_gain = sum(gain.values()) or 1.0
    importance = {
        group: round(100 * sum(gain[f] for f in cols) / total_gain, 1)
        for group, cols in SHAP_GROUPS.items()
    }

    order = np.argsort(pred)
    calibration = [
        {
            "predicted": round(float(pred[idx].mean()), 1),
            "actual": round(float(truth[idx].mean()), 1),
            "n": len(idx),
        }
        for idx in np.array_split(order, 8)
    ]
    edges = np.arange(-40, 45, 5)
    hist, _ = np.histogram(np.clip(truth - pred, -39.9, 39.9), bins=edges)
    residuals = [
        {"from": int(a), "to": int(b), "n": int(c)}
        for a, b, c in zip(edges[:-1], edges[1:], hist, strict=True)
    ]

    metrics: dict[str, Any] = {
        "calibration": calibration,
        "residual_histogram": residuals,
        "mae_days": round(mae, 2),
        "median_ae_days": round(med_ae, 2),
        "baseline_mae_days": round(b_mae, 2),
        "baseline_median_ae_days": round(b_med_ae, 2),
        "improvement_pct": round(100 * (1 - mae / b_mae), 1),
        "r2_log": round(1 - ss_res / ss_tot, 3),
        "sigma_log": round(sigma, 4),
        "interval80_coverage": round(float(((truth >= lo) & (truth <= hi)).mean()), 3),
        "mae_by_body_type": by_body,
        "importance_by_group_pct": importance,
        "n_train": len(train_df),
        "n_test": len(test_df),
        "train_period": [
            str(train_df["date_listed"].min().date()),
            str(train_df["date_listed"].max().date()),
        ],
        "test_period": [
            str(test_df["date_listed"].min().date()),
            str(test_df["date_listed"].max().date()),
        ],
        "maturity_days": settings.maturity_days,
        **counts,
        "boosting_rounds": settings.boosting_rounds,
        "baseline": "Median days to sell for the same vehicle model (training split)",
        "target": "log(1 + days_to_sell)",
        "algorithm": "LightGBM gradient-boosted trees",
        "synthetic_data": bool(
            features.loc[features["sold"].astype(bool), "is_synthetic"].astype(bool).all()
        ),
    }

    # The served model is refit on every matured listing with the same settings.
    full = _fit(
        model_matrix(data),
        np.log1p(data["days_to_sell"].to_numpy(dtype=float)),
        settings.boosting_rounds,
    )
    return DaysModel(booster=full, sigma_log=sigma, metrics=metrics)


if __name__ == "__main__":
    from app.data.loader import load_csv
    from app.features.build import build_features

    settings = get_settings()
    model = train(build_features(load_csv(settings.data_path).frame))
    model.save(settings.model_dir)
    for key in (
        "mae_days",
        "baseline_mae_days",
        "improvement_pct",
        "interval80_coverage",
        "r2_log",
        "n_train",
        "n_test",
    ):
        print(f"{key}: {model.metrics[key]}")
