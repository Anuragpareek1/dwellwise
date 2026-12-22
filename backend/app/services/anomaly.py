"""On track, Watch or Aging (requirement R2), plus the early "at risk" warning."""

from __future__ import annotations

from enum import StrEnum

import numpy as np
import pandas as pd

from app.config import Settings


class Status(StrEnum):
    AGING = "aging"
    WATCH = "watch"
    ON_TRACK = "on_track"


STATUS_LABELS = {Status.AGING: "Aging", Status.WATCH: "Watch", Status.ON_TRACK: "On track"}


def classify(days_on_lot: float, expected_days: float, settings: Settings) -> Status:
    """Aging needs both the ratio and the minimum gap. Exactly at a threshold is Watch."""
    gap = days_on_lot - expected_days
    if days_on_lot > settings.aging_ratio * expected_days and gap >= settings.aging_min_gap_days:
        return Status.AGING
    if days_on_lot >= settings.watch_ratio * expected_days:
        return Status.WATCH
    return Status.ON_TRACK


def classify_frame(days_on_lot: pd.Series, expected: pd.Series, settings: Settings) -> pd.Series:
    return pd.Series(
        [
            classify(float(d), float(e), settings)
            for d, e in zip(days_on_lot, expected, strict=True)
        ],
        index=days_on_lot.index,
    )


def aging_line(expected: pd.Series, settings: Settings) -> pd.Series:
    """Days on lot at which a car would turn Aging."""
    return pd.Series(
        np.maximum(settings.aging_ratio * expected, expected + settings.aging_min_gap_days),
        index=expected.index,
    )


def at_risk(risk_pct: pd.Series, status: pd.Series, settings: Settings) -> pd.Series:
    """Not aging yet, but as listed it will very likely cross the aging line.

    ``risk_pct`` is the model's chance (from the calibrated prediction spread) that a car like
    this, listed this way, is still unsold at the aging line.
    """
    return (risk_pct >= 100 * settings.at_risk_probability) & (status != Status.AGING)


def severity(days_on_lot: pd.Series, expected: pd.Series) -> pd.Series:
    """Days past expectation, never negative. Used to sort the inventory."""
    return pd.Series(np.maximum(0.0, days_on_lot - expected), index=days_on_lot.index)
