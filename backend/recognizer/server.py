"""Photo recognition service: which car is this? Runs offline with CLIP (open_clip).

Run from the D: environment (it needs torch, which the main backend does not have):
    set HF_HOME=D:\\dwellwise-ml\\hf
    D:\\dwellwise-ml\\venv\\Scripts\\python.exe -m uvicorn server:app --port 8010 ^
        --app-dir backend/recognizer
(or just double-click run_recognizer.cmd)

It compares the photo with text prompts for every make and model in the Kaggle label list
(``KAGGLE_DIR/models.csv``) and returns the closest matches with a confidence. Text embeddings
are computed once and cached next to the label list.
"""

from __future__ import annotations

import hashlib
import io
import os
import threading
from pathlib import Path
from typing import Any

import numpy as np
import open_clip
import pandas as pd
import torch
from fastapi import FastAPI, File, HTTPException, UploadFile
from PIL import Image, UnidentifiedImageError

KAGGLE_DIR = Path(
    os.environ.get("KAGGLE_DIR", Path(__file__).resolve().parents[2] / "data" / "kaggle")
)
MODEL, PRETRAINED = "ViT-B-32", "laion2b_s34b_b79k"
MIN_LISTINGS = 30  # ignore make/models seen fewer times in the data (typos, one-offs)
# Models sold outside the US (mostly India) that the US Kaggle data lacks. They can be named,
# but have no market data, and the response says so.
GLOBAL_MODELS = Path(__file__).with_name("global_models.csv")
CAR_PROMPTS = [
    "a photo of a car.",
    "a photo of an SUV.",
    "a photo of a pickup truck.",
    "a photo of a car parked outdoors.",
    "a photo of the inside of a car.",
    "a photo of a car dashboard.",
]
NOT_CAR_PROMPTS = [
    "a photo of a landscape.",
    "a photo of a sunset sky.",
    "a photo of a person.",
    "a selfie.",
    "a photo of a building.",
    "a photo of a room with furniture.",
    "a photo of an animal.",
    "a photo of food.",
    "a screenshot or a document.",
    "a photo of a motorcycle.",
    "a photo of a road with no cars.",
]
UNSURE_BELOW = 0.35  # top match confidence below this is shown as "not sure"
COLOURS = [
    "black",
    "white",
    "silver",
    "grey",
    "red",
    "blue",
    "green",
    "brown",
    "beige",
    "yellow",
    "orange",
    "gold",
]
VIEWS = {
    "front": "the front of a car",
    "rear": "the back of a car",
    "side": "the side profile of a car",
    "interior": "the interior and seats of a car",
    "dashboard": "the dashboard and steering wheel of a car",
    "trunk": "the open trunk of a car",
}
BODY_PROMPT = {
    "sedan": "a sedan",
    "suv": "an SUV",
    "truck": "a pickup truck",
    "wagon": "a station wagon",
    "hatchback": "a hatchback",
    "coupe": "a coupe",
    "minivan": "a minivan",
    "convertible": "a convertible",
    "van": "a van",
}

app = FastAPI(title="DwellWise recognizer")
torch.set_num_threads(max(1, (os.cpu_count() or 2) - 1))
_lock = threading.Lock()
_state: dict[str, Any] = {}


VARIANT_WORDS = {
    "hybrid",
    "plug-in",
    "phev",
    "energi",
    "unlimited",
    "heritage",
    "limited",
    "sport",
    "classic",
    "e-tron",
    "ev",
    "electric",
    "4xe",
    "prime",
    "hd",
    "lightning",
    "sportback",
    "coupe",
    "wagon",
    "cabriolet",
    "convertible",
    "max",
    "l",
    "xl",
    "cross",
    "hatchback",
    "sedan",
    "gt",
    "rs",
    "e-hybrid",
}


def _base_model(name: str) -> str:
    """Drop trailing variant words: "Camry Hybrid" -> "Camry", "RAV4 Hybrid" -> "RAV4"."""
    words = name.split()
    while len(words) > 1 and words[-1].lower() in VARIANT_WORDS:
        words.pop()
    return " ".join(words)


def _encode_text(model: Any, tok: Any, prompts: list[str]) -> torch.Tensor:
    out = []
    with torch.no_grad():
        for i in range(0, len(prompts), 256):
            t = model.encode_text(tok(prompts[i : i + 256]))
            out.append(t / t.norm(dim=-1, keepdim=True))
    return torch.cat(out)


def _load() -> dict[str, Any]:
    with _lock:
        if _state:
            return _state
        model, _, preprocess = open_clip.create_model_and_transforms(MODEL, pretrained=PRETRAINED)
        model.eval()
        tok = open_clip.get_tokenizer(MODEL)
        labels = pd.read_csv(KAGGLE_DIR / "models.csv")
        labels = labels.loc[labels["count"] >= MIN_LISTINGS].reset_index(drop=True)
        labels["in_market_data"] = True
        if GLOBAL_MODELS.exists():
            extra = pd.read_csv(GLOBAL_MODELS)
            extra["make_model"] = extra["make_name"] + " " + extra["model_name"]
            extra = extra.loc[
                ~extra["make_model"].str.lower().isin(labels["make_model"].str.lower())
            ]
            extra = extra.assign(count=0, in_market_data=False)
            labels = pd.concat([labels, extra], ignore_index=True)
        labels["base"] = (
            labels["make_name"] + " " + labels["model_name"].astype(str).map(_base_model)
        )
        digest = hashlib.sha1("|".join(labels["make_model"]).encode()).hexdigest()[:10]
        cache = KAGGLE_DIR / f"text_{MODEL}_{PRETRAINED}_{digest}.pt"
        if cache.exists():
            text = torch.load(cache)
        else:
            # Two prompts per model, averaged: steadier than one.
            a = _encode_text(
                model, tok, [f"a photo of a {m}, a type of car." for m in labels["make_model"]]
            )
            b = _encode_text(model, tok, [f"a photo of the {m}." for m in labels["make_model"]])
            text = a + b
            text = text / text.norm(dim=-1, keepdim=True)
            torch.save(text, cache)
        _state.update(
            model=model,
            preprocess=preprocess,
            labels=labels,
            text=text,
            colours=_encode_text(model, tok, [f"a photo of a {c} car." for c in COLOURS]),
            views=_encode_text(model, tok, [f"a photo of {v}." for v in VIEWS.values()]),
            bodies=_encode_text(model, tok, [f"a photo of {b}." for b in BODY_PROMPT.values()]),
            car=_encode_text(model, tok, CAR_PROMPTS),
            not_car=_encode_text(model, tok, NOT_CAR_PROMPTS),
        )
        return _state


def _softmax(x: torch.Tensor, scale: float = 100.0) -> np.ndarray:
    return torch.softmax(scale * x, dim=-1).numpy()


def _square_views(image: Image.Image) -> list[Image.Image]:
    """The whole photo padded to a square, plus square crops along its long side.

    CLIP only sees a centre square, so in a tall phone photo a car near the bottom is cut off.
    """
    w, h = image.size
    side = max(w, h)
    pad = Image.new("RGB", (side, side), (128, 128, 128))
    pad.paste(image, ((side - w) // 2, (side - h) // 2))
    views = [pad]
    short, long_ = min(w, h), max(w, h)
    if long_ > short * 1.2:
        for f in (0.0, 0.5, 1.0):
            off = int((long_ - short) * f)
            box = (off, 0, off + short, short) if w > h else (0, off, short, off + short)
            views.append(image.crop(box))
    else:
        views.append(image)
    return views


def _car_prob(st: dict[str, Any], emb: torch.Tensor) -> torch.Tensor:
    p = torch.softmax(100.0 * emb @ torch.cat([st["car"], st["not_car"]]).T, dim=-1)
    return p[:, : len(CAR_PROMPTS)].sum(dim=-1)


@app.get("/health")
def health() -> dict[str, Any]:
    st = _load()
    return {"status": "ok", "model": f"{MODEL}/{PRETRAINED}", "labels": len(st["labels"])}


@app.post("/identify")
async def identify(file: UploadFile = File(...)) -> dict[str, Any]:  # noqa: B008
    raw = await file.read(15 * 1024 * 1024 + 1)
    if len(raw) > 15 * 1024 * 1024:
        raise HTTPException(413, "The photo is larger than 15 MB.")
    try:
        image = Image.open(io.BytesIO(raw)).convert("RGB")
    except (UnidentifiedImageError, OSError):
        raise HTTPException(422, "That file is not a readable image.") from None
    st = _load()
    with torch.no_grad():
        batch = torch.stack([st["preprocess"](v) for v in _square_views(image)])
        embs = st["model"].encode_image(batch)
        embs = embs / embs.norm(dim=-1, keepdim=True)
    car_ps = _car_prob(st, embs)
    # Whole photo plus the crop that looks most like a car.
    best = int(car_ps[1:].argmax()) + 1
    img = embs[0] + embs[best]
    img = (img / img.norm()).unsqueeze(0)
    car_p = float(max(car_ps[0], car_ps[best]))
    probs = _softmax(img @ st["text"].T)[0]
    labels = st["labels"].assign(p=probs)
    # Variants of one model (Camry / Camry Hybrid, Wrangler / Wrangler Unlimited) share the vote.
    grouped = (
        labels.sort_values("count", ascending=False)
        .groupby("base", sort=False)
        .agg(
            make=("make_name", "first"),
            model=("model_name", "first"),
            make_model=("make_model", "first"),
            body=("body", "first"),
            p=("p", "sum"),
            listings=("count", "sum"),
            in_market_data=("in_market_data", "first"),
            year_min=("year_min", "min"),
            year_max=("year_max", "max"),
        )
        .sort_values("p", ascending=False)
        .head(5)
    )
    matches = [
        {
            "make": str(r.make),
            "model": str(r.model),
            "make_model": str(r.make_model),
            "body_type": str(r.body),
            "confidence": round(float(r.p), 3),
            "listings": int(r.listings),
            "in_market_data": bool(r.in_market_data),
            "years": None if pd.isna(r.year_min) else [int(r.year_min), int(r.year_max)],
        }
        for r in grouped.itertuples()
    ]
    colour_p = _softmax(img @ st["colours"].T)[0]
    view_p = _softmax(img @ st["views"].T)[0]
    body_p = _softmax(img @ st["bodies"].T)[0]
    return {
        "is_car": car_p >= 0.5,
        "car_confidence": round(car_p, 3),
        "unsure": bool(not matches or matches[0]["confidence"] < UNSURE_BELOW),
        "matches": matches,
        "colour": COLOURS[int(colour_p.argmax())],
        "colour_confidence": round(float(colour_p.max()), 3),
        "view": list(VIEWS)[int(view_p.argmax())],
        "body_type": list(BODY_PROMPT)[int(body_p.argmax())],
        "model": f"CLIP {MODEL} ({PRETRAINED})",
    }
