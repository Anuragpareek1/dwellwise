"""Per-car explanations (requirement R3).

Two numbers anchor every explanation:
- **As listed**: the model's prediction for the car exactly as it is listed today.
- **Expected** (the benchmark): the prediction for the same car with a best-practice listing
  (30+ clean photos, every angle, complete details), at market price position, averaged over
  the group's stores. The benchmark does not assume the car could be at the fastest store: store
  fit is measured against a typical store, so it can add days (a slow store for this kind of
  car) or take them away (a fast one). The fastest store is still offered as a fix.

The difference between them is split across the four factors with **group Shapley values**:
each factor's effect is averaged over all 16 orders of fixing the factors, so the four numbers
add up exactly to the explained gap. Whatever is left between "as listed" and the actual days on
the lot is reported as *unexplained* (market demand or something not recorded).
"""

from __future__ import annotations

from dataclasses import dataclass
from itertools import combinations
from math import factorial

import numpy as np
import pandas as pd

from app.data.catalog import STORES
from app.features.build import FACTORS, SHAP_GROUPS, recompute_derived, reset_factor
from app.ml.predict import DaysModel


@dataclass
class Explanations:
    """Columns: as_listed_days, expected_days, best_store, non_price_days, contrib_<factor>."""

    frame: pd.DataFrame
    shap_groups: pd.DataFrame  # % effect on predicted days per SHAP group, vs the average car


def best_stores(model: DaysModel, frame: pd.DataFrame) -> pd.Series:
    """Fastest store for each car once its listing and price position are at best practice."""
    base = frame
    for factor in ("photos", "listing", "price"):
        base = reset_factor(base, factor)
    preds = []
    for store in sorted(STORES):
        moved = base.copy()
        moved["store_id"] = store
        moved = recompute_derived(moved)
        preds.append(model.predict_days(moved))
    matrix = np.vstack(preds).T
    return pd.Series(np.array(sorted(STORES))[matrix.argmin(axis=1)], index=frame.index)


def _coalition_frames(frame: pd.DataFrame, coalition: tuple[str, ...]) -> list[pd.DataFrame]:
    """Frames whose mean prediction is the value of this coalition.

    A coalition with "store" is evaluated at every store and averaged: the typical store.
    """
    out = frame
    for factor in coalition:
        if factor != "store":
            out = reset_factor(out, factor)
    if "store" not in coalition:
        return [out]
    frames = []
    for store in sorted(STORES):
        moved = out.copy()
        moved["store_id"] = store
        frames.append(recompute_derived(moved))
    return frames


def explain(model: DaysModel, frame: pd.DataFrame) -> Explanations:
    stores = best_stores(model, frame)
    n_players = len(FACTORS)
    coalitions = [c for k in range(n_players + 1) for c in combinations(FACTORS, k)]
    parts = [_coalition_frames(frame, c) for c in coalitions]
    stacked = pd.concat([f for group in parts for f in group], ignore_index=True)
    flat = model.predict_days(stacked).reshape(-1, len(frame))
    value_of: dict[tuple[str, ...], np.ndarray] = {}
    row = 0
    for c, group in zip(coalitions, parts, strict=True):
        value_of[c] = flat[row : row + len(group)].mean(axis=0)
        row += len(group)

    out = pd.DataFrame(index=frame.index)
    out["as_listed_days"] = value_of[()]
    out["expected_days"] = value_of[tuple(FACTORS)]
    out["best_store"] = stores
    # Days the manager can win back today at this store, without touching price:
    # photos and listing at best practice, nothing else changed.
    out["non_price_days"] = value_of[()] - value_of[("photos", "listing")]
    for factor in FACTORS:
        total = np.zeros(len(frame))
        others = [f for f in FACTORS if f != factor]
        for k in range(len(others) + 1):
            weight = factorial(k) * factorial(n_players - k - 1) / factorial(n_players)
            for subset in combinations(others, k):
                without = tuple(f for f in FACTORS if f in subset)
                with_f = tuple(f for f in FACTORS if f in subset or f == factor)
                total += weight * (value_of[without] - value_of[with_f])
        out[f"contrib_{factor}"] = total  # days this factor adds

    shap, _ = model.shap_log(frame)
    groups = pd.DataFrame(
        {g: 100 * (np.exp(shap[list(cols)].sum(axis=1)) - 1) for g, cols in SHAP_GROUPS.items()},
        index=frame.index,
    )
    return Explanations(frame=out, shap_groups=groups)
