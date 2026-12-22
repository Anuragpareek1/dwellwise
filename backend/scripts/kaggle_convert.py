"""Convert the Kaggle "US Used Cars" dump (CarGurus, snapshot of 2020-09-09) into small files.

Usage (from backend/):
    python scripts/kaggle_convert.py D:/archive.zip D:/dwellwise-ml/kaggle

Reads the 9.5 GB CSV straight out of the zip in chunks and writes:
- ``models.csv``: every used make/model with its count, body type, median price, median days
  listed. Used as the label list for photo recognition.
- ``listings.csv.gz``: a reproducible sample of used listings (about 1 in 8) for comparables.

The dataset has no sale outcomes: every row was still for sale on the snapshot date, and
``daysonmarket`` is days listed so far. It is used as that and nothing else.
"""

from __future__ import annotations

import sys
import time
import zipfile
from pathlib import Path

import numpy as np
import pandas as pd

COLUMNS = [
    "vin",
    "listing_id",
    "make_name",
    "model_name",
    "year",
    "mileage",
    "price",
    "body_type",
    "city",
    "dealer_zip",
    "sp_name",
    "daysonmarket",
    "listed_date",
    "description",
    "major_options",
    "trim_name",
    "exterior_color",
    "interior_color",
    "has_accidents",
    "owner_count",
    "is_new",
    "main_picture_url",
]
BODY = {
    "SUV / Crossover": "suv",
    "Sedan": "sedan",
    "Pickup Truck": "truck",
    "Wagon": "wagon",
    "Hatchback": "hatchback",
    "Coupe": "coupe",
    "Minivan": "minivan",
    "Convertible": "convertible",
    "Van": "van",
}
SAMPLE_EVERY = 8


def _options_count(s: pd.Series) -> pd.Series:
    text = s.fillna("").astype(str)
    return text.str.count("'") // 2


def convert(src: Path, out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    zf = zipfile.ZipFile(src)
    name = next(i.filename for i in zf.infolist() if i.filename.endswith(".csv"))
    agg: list[pd.DataFrame] = []
    sample_path = out / "listings.csv.gz"
    parts: list[pd.DataFrame] = []
    rows = kept = 0
    t0 = time.time()
    with zf.open(name) as fh:
        reader = pd.read_csv(
            fh, usecols=COLUMNS, chunksize=200_000, low_memory=False, on_bad_lines="skip"
        )
        for chunk in reader:
            rows += len(chunk)
            used = chunk.loc[chunk["is_new"].astype(str).str.lower() != "true"].copy()
            used = used.dropna(subset=["make_name", "model_name", "price", "year"])
            used["body"] = used["body_type"].map(BODY).fillna("other")
            used["make_model"] = (
                used["make_name"].str.strip() + " " + used["model_name"].astype(str).str.strip()
            )
            agg.append(
                used.groupby(["make_name", "model_name", "make_model"], observed=True).agg(
                    count=("price", "size"),
                    body=("body", lambda b: b.mode().iat[0] if len(b) else "other"),
                    price_sum=("price", "sum"),
                    days_sum=("daysonmarket", "sum"),
                    year_min=("year", "min"),
                    year_max=("year", "max"),
                )
            )
            ids = pd.to_numeric(used["listing_id"], errors="coerce").fillna(0).astype(np.int64)
            pick = used.loc[ids % SAMPLE_EVERY == 0].copy()
            pick["description_length"] = pick["description"].fillna("").astype(str).str.len()
            pick["options_count"] = _options_count(pick["major_options"])
            pick = pick.drop(columns=["description", "major_options", "is_new"])
            parts.append(pick)
            kept += len(pick)
            print(f"{rows:>9,} rows read · {kept:,} sampled · {time.time() - t0:.0f}s", flush=True)

    samples = pd.concat(parts, ignore_index=True)
    samples.to_csv(sample_path, index=False, compression="gzip")
    models = (
        pd.concat(agg)
        .groupby(level=[0, 1, 2])
        .agg(
            count=("count", "sum"),
            body=("body", "first"),
            price_sum=("price_sum", "sum"),
            days_sum=("days_sum", "sum"),
            year_min=("year_min", "min"),
            year_max=("year_max", "max"),
        )
        .reset_index()
    )
    models["mean_price"] = (models["price_sum"] / models["count"]).round(0)
    models["mean_days_listed"] = (models["days_sum"] / models["count"]).round(1)
    models = models.drop(columns=["price_sum", "days_sum"]).sort_values("count", ascending=False)
    models.to_csv(out / "models.csv", index=False)
    print(f"done: {rows:,} rows, {len(models):,} make/models, {len(samples):,} sampled listings")


if __name__ == "__main__":
    convert(Path(sys.argv[1]), Path(sys.argv[2]))
