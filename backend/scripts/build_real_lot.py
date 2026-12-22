"""Build the "real lot" dataset: real Kaggle listings on the lot, sample sold history behind them.

Usage (from backend/):
    python scripts/build_real_lot.py D:/archive.zip

Writes ``data/real/vehicles.csv`` and prints the two settings to put in ``.env``:
    DATA_PATH=<repo>/data/real/vehicles.csv
    AS_OF_DATE=2020-09-09

Why both kinds of rows:
- The lot (unsold cars) is every used sedan, SUV, truck and wagon listed by four real Dallas-area
  dealers in the Kaggle "US Used Cars" snapshot (CarGurus, 2020-09-09): real make, model, trim,
  year, mileage, price, description, options and days listed.
- That data has no sold cars, so the days-to-sell model cannot learn from it. It keeps learning
  from the sample sold history, generated around the same snapshot date so the dates line up.
- Kaggle has no photo data. Real cars get photos at the standard (so photos explain 0 days) and
  ``photos_in_data = False``, which the app shows as "not in data".
- Stores keep their demo names: store behaviour comes from the sample history, so it is not
  attributed to the real dealers. Each car carries its real dealer and city.
"""

from __future__ import annotations

import ast
import re
import sys
import zipfile
from datetime import date
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.config import REPO_ROOT
from app.data.catalog import ANGLES, MODELS_BY_NAME
from app.data.generate import generate
from app.features.build import BEST_PHOTO_COUNT

SNAPSHOT = date(2020, 9, 9)
DEALERS = {  # dealer name in the Kaggle data -> demo store
    "Crest Nissan": "S1",
    "Freeman Hyundai Mazda": "S2",
    "Hendrick Volkswagen Frisco": "S3",
    "Rockwall Ford": "S4",
}
BODY = {"SUV / Crossover": "suv", "Sedan": "sedan", "Pickup Truck": "truck", "Wagon": "wagon"}
# Kaggle model names that are the same car as a model in the built-in catalog.
CATALOG_ALIAS = {
    "Chevrolet Silverado 1500": "Chevrolet Silverado",
    "Jeep Wrangler Unlimited": "Jeep Wrangler",
}
SERVICE = re.compile(r"service (?:record|history|report)s?|maintenance record|well serviced", re.I)
HISTORY = re.compile(r"carfax|autocheck|vehicle history", re.I)
COLUMNS = [
    "vin",
    "make_name",
    "model_name",
    "year",
    "mileage",
    "price",
    "body_type",
    "city",
    "sp_name",
    "daysonmarket",
    "listed_date",
    "description",
    "major_options",
    "trim_name",
    "exterior_color",
    "has_accidents",
    "is_new",
    "main_picture_url",
]
OUT = REPO_ROOT / "data" / "real" / "vehicles.csv"
KAGGLE_MODELS = REPO_ROOT / "data" / "kaggle" / "models.csv"


def _options(text: object) -> int:
    if not isinstance(text, str) or not text.startswith("["):
        return 0
    try:
        return len(ast.literal_eval(text))
    except (ValueError, SyntaxError):
        return 0


def _popularity() -> dict[str, float]:
    """Model popularity in the same 0.5-0.95 range as the catalog, from Kaggle listing counts."""
    counts = pd.read_csv(KAGGLE_MODELS).set_index("make_model")["count"]
    rank = counts.rank(pct=True)
    return (0.5 + 0.45 * rank).round(3).to_dict()


def real_lot(src: Path) -> pd.DataFrame:
    parts = []
    with zipfile.ZipFile(src) as zf:
        name = next(i.filename for i in zf.infolist() if i.filename.endswith(".csv"))
        with zf.open(name) as fh:
            for chunk in pd.read_csv(fh, usecols=COLUMNS, chunksize=200_000, low_memory=False):
                keep = chunk["sp_name"].isin(DEALERS.keys())
                keep &= chunk["is_new"].astype(str).str.lower() != "true"
                keep &= chunk["body_type"].isin(BODY.keys())
                parts.append(chunk.loc[keep])
    raw = pd.concat(parts, ignore_index=True).dropna(subset=["price", "mileage", "year"])
    popularity = _popularity()
    make_model = raw["make_name"].str.strip() + " " + raw["model_name"].astype(str).str.strip()
    desc = raw["description"].fillna("").astype(str)
    colour = raw["exterior_color"].fillna("").astype(str)
    df = pd.DataFrame(
        {
            "vin": raw["vin"],
            "store_id": raw["sp_name"].map(DEALERS),
            "make": raw["make_name"].str.strip(),
            "model": raw["model_name"].astype(str).str.strip(),
            "make_model": make_model.replace(CATALOG_ALIAS),
            "body_type": raw["body_type"].map(BODY),
            "year": raw["year"].astype(int),
            "mileage": raw["mileage"].round(),
            "segment_popularity": [
                MODELS_BY_NAME[m].popularity if m in MODELS_BY_NAME else popularity.get(orig, 0.5)
                for m, orig in zip(make_model.replace(CATALOG_ALIAS), make_model, strict=True)
            ],
            "list_price": raw["price"],
            "date_listed": raw["listed_date"],
            "photo_count": BEST_PHOTO_COUNT,
            "share_dark": 0.0,
            "share_blurry": 0.0,
            "description_length": desc.str.len(),
            "has_trim": raw["trim_name"].notna(),
            "features_count": raw["major_options"].map(_options),
            "has_service_history": desc.str.contains(SERVICE),
            "has_history_report": raw["has_accidents"].notna() | desc.str.contains(HISTORY),
            "has_colors": (colour != "") & (colour.str.upper() != "UNKNOWN"),
            "days_on_lot": raw["daysonmarket"].astype(int),
            "sold": False,
            "days_to_sell": pd.NA,
            "is_synthetic": False,
            "source": "kaggle",
            "photos_in_data": False,
            "dealer": raw["sp_name"],
            "city": raw["city"],
            "trim": raw["trim_name"],
            "picture_url": raw["main_picture_url"],
        }
    )
    for angle in ANGLES:
        df[f"angle_{angle}"] = True
    return df


def sold_history() -> pd.DataFrame:
    df = generate(as_of=SNAPSHOT)
    df = df.loc[df["sold"].astype(bool)].copy()
    df["source"] = "sample"
    df["photos_in_data"] = True
    return df


def main(src: Path) -> None:
    lot = real_lot(src)
    history = sold_history()
    out = pd.concat([history, lot], ignore_index=True)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    out.to_csv(OUT, index=False)
    print(f"real lot: {len(lot)} cars from {lot['dealer'].nunique()} dealers")
    print(lot.groupby(["store_id", "dealer", "city"]).size().to_string())
    print(f"sample sold history: {len(history)} cars")
    print(f"wrote {OUT}\nSet in .env:\n  DATA_PATH={OUT.as_posix()}\n  AS_OF_DATE={SNAPSHOT}")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
