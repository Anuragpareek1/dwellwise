"""Listing completeness score, 0 to 100 (requirement R4)."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

import pandas as pd


@dataclass(frozen=True)
class ChecklistItem:
    key: str
    label: str
    weight: int
    passes: Callable[[Any], Any]


CHECKLIST: tuple[ChecklistItem, ...] = (
    ChecklistItem(
        "description",
        "Description of at least 300 characters",
        20,
        lambda r: r["description_length"] >= 300,
    ),
    ChecklistItem("trim", "Trim", 10, lambda r: r["has_trim"]),
    ChecklistItem("features", "At least 8 listed features", 20, lambda r: r["features_count"] >= 8),
    ChecklistItem("service_history", "Service history", 15, lambda r: r["has_service_history"]),
    ChecklistItem(
        "history_report", "Vehicle history report", 15, lambda r: r["has_history_report"]
    ),
    ChecklistItem("colors", "Exterior and interior colours", 10, lambda r: r["has_colors"]),
    ChecklistItem("photos", "At least 20 photos", 10, lambda r: r["photo_count"] >= 20),
)

assert sum(item.weight for item in CHECKLIST) == 100


def completeness_score(frame: pd.DataFrame) -> pd.Series:
    """Vectorised score for every row."""
    score = pd.Series(0.0, index=frame.index)
    for item in CHECKLIST:
        score += item.passes(frame).astype(bool).astype(float) * item.weight
    return score


def missing_items(row: Any) -> list[ChecklistItem]:
    """Checklist items a single listing does not meet."""
    return [item for item in CHECKLIST if not bool(item.passes(row))]
