"""Photo metrics and the photo score, 0 to 100 (requirement R5).

Two paths share one scoring rule:
- ``photo_score`` works from listing metadata (count, dark share, blurry share, angles).
- ``analyze_image`` and ``score_photo_set`` measure real images with numpy: mean brightness and
  sharpness as the variance of the Laplacian, the same measure OpenCV's ``cv2.Laplacian`` gives.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd
from PIL import Image

from app.data.catalog import ANGLES

FULL_CREDIT_PHOTOS = 25
DARK_BRIGHTNESS = 70.0
BLURRY_LAPLACIAN_VAR = 100.0
ANALYSIS_MAX_SIDE = 640


def angle_coverage(frame: pd.DataFrame) -> pd.Series:
    return sum(frame[f"angle_{a}"].astype(int) for a in ANGLES)


def photo_score_values(
    count: pd.Series | np.ndarray | float,
    share_dark: pd.Series | np.ndarray | float,
    share_blurry: pd.Series | np.ndarray | float,
    angles: pd.Series | np.ndarray | float,
) -> np.ndarray:
    """40% count, 20% brightness, 20% sharpness, 20% angle coverage. No photos scores 0."""
    count_a = np.asarray(count, dtype=float)
    score = (
        40 * np.minimum(count_a, FULL_CREDIT_PHOTOS) / FULL_CREDIT_PHOTOS
        + 20 * (1 - np.asarray(share_dark, dtype=float))
        + 20 * (1 - np.asarray(share_blurry, dtype=float))
        + 20 * np.asarray(angles, dtype=float) / len(ANGLES)
    )
    return np.where(count_a <= 0, 0.0, np.round(score, 1))


def photo_score(frame: pd.DataFrame) -> pd.Series:
    values = photo_score_values(
        frame["photo_count"], frame["share_dark"], frame["share_blurry"], angle_coverage(frame)
    )
    return pd.Series(values, index=frame.index)


def missing_angles(row: pd.Series) -> list[str]:
    return [a for a in ANGLES if not bool(row[f"angle_{a}"])]


@dataclass(frozen=True)
class ImageMetrics:
    brightness: float
    sharpness: float
    is_dark: bool
    is_blurry: bool


def _laplacian_variance(gray: np.ndarray) -> float:
    g = gray.astype(float)
    lap = (
        g[:-2, 1:-1] + g[2:, 1:-1] + g[1:-1, :-2] + g[1:-1, 2:] - 4 * g[1:-1, 1:-1]
    )  # 4-neighbour Laplacian kernel
    return float(lap.var()) if lap.size else 0.0


def analyze_image(image: Image.Image) -> ImageMetrics:
    gray = image.convert("L")
    if max(gray.size) > ANALYSIS_MAX_SIDE:
        gray.thumbnail((ANALYSIS_MAX_SIDE, ANALYSIS_MAX_SIDE))
    pixels = np.asarray(gray)
    brightness = float(pixels.mean()) if pixels.size else 0.0
    sharpness = _laplacian_variance(pixels)
    return ImageMetrics(
        brightness=round(brightness, 1),
        sharpness=round(sharpness, 1),
        is_dark=brightness < DARK_BRIGHTNESS,
        is_blurry=sharpness < BLURRY_LAPLACIAN_VAR,
    )


def score_photo_set(metrics: list[ImageMetrics], angles_covered: int = 0) -> float:
    if not metrics:
        return 0.0
    n = len(metrics)
    dark = sum(m.is_dark for m in metrics) / n
    blurry = sum(m.is_blurry for m in metrics) / n
    return float(photo_score_values(n, dark, blurry, angles_covered))
