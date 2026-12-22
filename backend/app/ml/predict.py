"""Model wrapper: days-to-sell predictions, exact TreeSHAP and exceedance probability."""

from __future__ import annotations

import json
import math
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import lightgbm as lgb
import numpy as np
import pandas as pd

from app.features.build import FEATURES, model_matrix

MODEL_FILE = "dws_model.txt"
FEATURE_FILE = "feature_list.json"
METRICS_FILE = "metrics.json"
Z_80 = 1.2815515655446004  # two-sided 80% interval


def _normal_sf(z: np.ndarray) -> np.ndarray:
    erfc = np.vectorize(math.erfc)
    return np.asarray(0.5 * erfc(z / math.sqrt(2)), dtype=float)


@dataclass
class DaysModel:
    booster: lgb.Booster
    sigma_log: float  # spread of log residuals, estimated on the held-out test set
    metrics: dict[str, Any]

    def predict_log(self, frame: pd.DataFrame) -> np.ndarray:
        return np.asarray(self.booster.predict(model_matrix(frame)), dtype=float)

    def predict_days(self, frame: pd.DataFrame) -> np.ndarray:
        return np.expm1(self.predict_log(frame))

    def interval(self, frame: pd.DataFrame) -> tuple[np.ndarray, np.ndarray]:
        mu = self.predict_log(frame)
        return np.expm1(mu - Z_80 * self.sigma_log), np.expm1(mu + Z_80 * self.sigma_log)

    def exceedance(self, frame: pd.DataFrame, days: np.ndarray) -> np.ndarray:
        """Chance a car like this, listed this way, is still unsold after ``days``."""
        mu = self.predict_log(frame)
        z = (np.log1p(np.asarray(days, dtype=float)) - mu) / self.sigma_log
        return _normal_sf(z)

    def shap_log(self, frame: pd.DataFrame) -> tuple[pd.DataFrame, np.ndarray]:
        """Exact TreeSHAP values on the log scale, plus the expected value per row."""
        contrib = np.asarray(
            self.booster.predict(model_matrix(frame), pred_contrib=True), dtype=float
        )
        values = pd.DataFrame(contrib[:, :-1], columns=list(FEATURES), index=frame.index)
        return values, contrib[:, -1]

    def save(self, directory: Path) -> None:
        directory.mkdir(parents=True, exist_ok=True)
        self.booster.save_model(str(directory / MODEL_FILE))
        (directory / FEATURE_FILE).write_text(
            json.dumps({"features": list(FEATURES), "sigma_log": self.sigma_log}, indent=2)
        )
        (directory / METRICS_FILE).write_text(json.dumps(self.metrics, indent=2))

    @classmethod
    def load(cls, directory: Path) -> DaysModel:
        meta = json.loads((directory / FEATURE_FILE).read_text())
        if meta["features"] != list(FEATURES):
            raise ValueError("Saved model was trained on a different feature list; retrain.")
        booster = lgb.Booster(model_file=str(directory / MODEL_FILE))
        metrics = json.loads((directory / METRICS_FILE).read_text())
        return cls(booster=booster, sigma_log=float(meta["sigma_log"]), metrics=metrics)
