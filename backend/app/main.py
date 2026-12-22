"""DwellWise API. Run: ``uvicorn app.main:app --reload`` from backend/."""

from __future__ import annotations

import io
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated, Any, cast

import numpy as np
import pandas as pd
from fastapi import FastAPI, File, HTTPException, Query, Request, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from PIL import Image, UnidentifiedImageError

from app import schemas as s
from app.config import get_settings
from app.data.catalog import ANGLES, STORES
from app.features.build import FACTOR_LABELS, FACTORS, SHAP_LABELS
from app.features.listing import CHECKLIST
from app.features.photos import analyze_image, score_photo_set
from app.features.price_position import LEVEL_LABELS, comparables
from app.services.anomaly import Status
from app.services.ask import answer_question, answer_with_llm
from app.services.ask import to_dict as ask_dict
from app.services.insights import lot_insights
from app.services.llm import draft_description, llm_enabled
from app.services.narrative import explanation, factor_detail, price_note
from app.services.peers import peer_story
from app.services.whatif import simulate
from app.state import AppState, build_state, outlook, survival

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
MAX_PHOTOS = 40
MAX_PHOTO_BYTES = 12 * 1024 * 1024


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    app.state.dws = build_state()
    yield


app = FastAPI(
    title="DwellWise API",
    version="1.0.0",
    description="Explains why a used vehicle is aging past its predicted days to sell. "
    "Never sets or recommends a price.",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in get_settings().cors_origins.split(",") if o.strip()],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


@app.exception_handler(RequestValidationError)
async def _validation(_: Request, exc: RequestValidationError) -> JSONResponse:
    errors = exc.errors()
    for err in errors:
        if err.get("type") == "price_not_a_lever":
            return JSONResponse(status_code=400, content={"detail": err["msg"]})
    return JSONResponse(status_code=422, content={"detail": jsonable(errors)})


@app.exception_handler(Exception)
async def _unexpected(_: Request, exc: Exception) -> JSONResponse:
    """Return the real reason as JSON instead of a bare "Internal Server Error"."""
    logging.getLogger("dwellwise").exception("Unhandled error")
    return JSONResponse(status_code=500, content={"detail": f"{type(exc).__name__}: {exc}"})


def jsonable(value: Any) -> Any:
    from fastapi.encoders import jsonable_encoder

    return jsonable_encoder(value, custom_encoder={Exception: str})


def state(request: Request) -> AppState:
    return request.app.state.dws


def _car(st: AppState, vin: str) -> dict[str, Any]:
    try:
        return st.car(vin)
    except KeyError:
        raise HTTPException(404, f"No car with VIN {vin} is on the lot.") from None


def _title(car: dict[str, Any]) -> str:
    return f"{int(car['year'])} {car['make']} {car['model']}"


def _text(car: dict[str, Any], key: str) -> str | None:
    v = car.get(key)
    return v if isinstance(v, str) and v else None


def _summary(car: dict[str, Any]) -> s.VehicleSummary:
    return s.VehicleSummary(
        source=_text(car, "source") or "sample",
        trim=_text(car, "trim"),
        dealer=_text(car, "dealer"),
        city=_text(car, "city"),
        picture_url=_text(car, "picture_url"),
        photos_in_data=bool(car.get("photos_in_data", True)),
        vin=car["vin"],
        store_id=car["store_id"],
        store_name=STORES.get(car["store_id"], ""),
        title=_title(car),
        body_type=car["body_type"],
        year=int(car["year"]),
        mileage=int(car["mileage"]),
        date_listed=car["date_listed"].date().isoformat(),
        days_on_lot=int(car["days_on_lot"]),
        expected_days=round(car["expected_days"], 1),
        as_listed_days=round(car["as_listed_days"], 1),
        gap_days=round(car["gap_days"], 1),
        status=car["status"].value,
        at_risk=bool(car["at_risk"]),
        aging_risk_pct=float(car["aging_risk_pct"]),
        exceedance_pct=float(car["exceedance_pct"]),
        top_cause=cast(
            s.FactorName | None, car["top_cause"] if isinstance(car["top_cause"], str) else None
        ),
        photo_score=float(car["photo_score"]),
        completeness_score=float(car["completeness_score"]),
        price_percentile=float(car["price_percentile_adj"]),
        days_recoverable=float(car["days_recoverable"]),
        factor_days={f: round(float(car[f"contrib_{f}"]), 1) for f in FACTORS},
        unexplained_days=round(float(car["unexplained_days"]), 1),
        days_to_aging=float(car["days_to_aging"]),
    )


@app.get("/api/health")
def health(request: Request) -> dict[str, Any]:
    st = state(request)
    return {"status": "ok", "on_lot": len(st.lot), "startup_seconds": st.timings.get("total_s")}


@app.get("/api/summary", response_model=s.Summary)
def summary(request: Request) -> s.Summary:
    st = state(request)
    lot = st.lot
    counts = lot["status"].value_counts()
    return s.Summary(
        on_lot=len(lot),
        aging=int(counts.get(Status.AGING, 0)),
        watch=int(counts.get(Status.WATCH, 0)),
        on_track=int(counts.get(Status.ON_TRACK, 0)),
        at_risk=int(lot["at_risk"].sum()),
        avg_days_on_lot=round(float(lot["days_on_lot"].mean()), 1),
        days_recoverable=round(float(lot["days_recoverable"].sum()), 0),
        as_of_date=st.settings.as_of_date.isoformat(),
        synthetic=bool(lot["is_synthetic"].astype(bool).all()),
        lot_source="kaggle" if "source" in lot and (lot["source"] == "kaggle").all() else "sample",
        warnings=st.warnings,
        outlook=[
            s.Outlook(
                horizon_days=h,
                aging_now=int(counts.get(Status.AGING, 0)),
                expected_new_aging=round(outlook(lot, st.model.sigma_log, h, "as_listed_days"), 1),
                expected_new_aging_with_fixes=round(
                    outlook(lot, st.model.sigma_log, h, "fixed_days"), 1
                ),
            )
            for h in (7, 14, 30)
        ],
        cause_mix=[
            s.CauseShare(
                factor=f,
                label=FACTOR_LABELS.get(f, "Not explained by the listing"),
                days=round(float(v), 0),
            )
            for f, v in _cause_mix(lot).items()
        ],
    )


def _cause_mix(lot: Any) -> dict[str, float]:
    """Days each cause adds across every flagged car, plus the unexplained share."""
    flagged = lot.loc[lot["status"] != Status.ON_TRACK]
    mix = {f: float(flagged[f"contrib_{f}"].clip(lower=0).sum()) for f in FACTORS}
    mix["unexplained"] = float(flagged["unexplained_days"].clip(lower=0).sum())
    return mix


@app.get("/api/vehicles", response_model=s.VehicleList)
def vehicles(
    request: Request,
    status: Annotated[s.StatusName | None, Query()] = None,
    store: Annotated[str | None, Query()] = None,
    at_risk: Annotated[bool | None, Query()] = None,
    q: Annotated[str | None, Query(max_length=60)] = None,
    sort: Annotated[str, Query(pattern="^(gap|days|exceedance|recoverable)$")] = "gap",
) -> s.VehicleList:
    lot = state(request).lot
    if status:
        lot = lot.loc[lot["status"] == Status(status)]
    if store:
        lot = lot.loc[lot["store_id"] == store]
    if at_risk is not None:
        lot = lot.loc[lot["at_risk"] == at_risk]
    if q:
        text = (lot["vin"] + " " + lot["make_model"] + " " + lot["year"].astype(str)).str.lower()
        lot = lot.loc[text.str.contains(q.lower(), regex=False)]
    order = {
        "gap": "gap_days",
        "days": "days_on_lot",
        "exceedance": "exceedance_pct",
        "recoverable": "days_recoverable",
    }[sort]
    lot = lot.sort_values(order, ascending=(sort == "exceedance"))
    return s.VehicleList(total=len(lot), vehicles=[_summary(c) for c in lot.to_dict("records")])


@app.get("/api/vehicles/{vin}", response_model=s.VehicleDetail)
def vehicle(vin: str, request: Request) -> s.VehicleDetail:
    car = _car(state(request), vin)
    return s.VehicleDetail(
        **_summary(car).model_dump(),
        make=car["make"],
        model=car["model"],
        list_price=float(car["list_price"]),
        photo_count=int(car["photo_count"]),
        share_dark=float(car["share_dark"]),
        share_blurry=float(car["share_blurry"]),
        angles={a: bool(car[f"angle_{a}"]) for a in ANGLES},
        description_length=int(car["description_length"]),
        features_count=int(car["features_count"]),
        listing_checklist=[
            s.ChecklistRow(label=i.label, weight=i.weight, done=bool(i.passes(car)))
            for i in CHECKLIST
        ],
        price_vs_median_pct=float(car["price_vs_median_pct"]),
        comps_count=int(car["comps_count"]),
        comps_level=LEVEL_LABELS[car["comps_level"]],
        interval80_days=(float(car["interval_lo"]), float(car["interval_hi"])),
        is_synthetic=bool(car["is_synthetic"]),
    )


@app.get("/api/vehicles/{vin}/explain", response_model=s.Explanation)
def explain_vehicle(vin: str, request: Request) -> s.Explanation:
    st = state(request)
    car = _car(st, vin)
    factors = sorted(
        (
            s.Factor(
                factor=cast(s.FactorName, f),
                label=FACTOR_LABELS[f],
                days=round(float(car[f"contrib_{f}"]), 1),
                detail=factor_detail(f, car),
            )
            for f in FACTORS
        ),
        key=lambda x: -x.days,
    )
    shap_row = st.shap_groups.loc[st.lot.index[st.lot["vin"] == vin][0]]
    fixes = st.actions.loc[st.actions["vin"] == vin]
    return s.Explanation(
        vin=vin,
        status=car["status"].value,
        summary=explanation(car),
        days_on_lot=int(car["days_on_lot"]),
        expected_days=round(car["expected_days"], 1),
        as_listed_days=round(car["as_listed_days"], 1),
        unexplained_days=round(car["unexplained_days"], 1),
        factors=factors,
        shap_groups=[
            s.ShapGroup(group=g, label=SHAP_LABELS[g], effect_pct=round(float(v), 1))
            for g, v in shap_row.sort_values(key=lambda x: -x.abs()).items()
        ],
        fixes=[
            s.FixAction(
                key=r["key"],
                factor=r["factor"],
                title=r["title"],
                effort=r["effort"],
                days_saved=r["days_saved"],
            )
            for r in fixes.to_dict("records")
        ],
        price_note=price_note(car),
        best_store=str(car["best_store"]),
    )


@app.get("/api/vehicles/{vin}/comparables", response_model=s.ComparablesResponse)
def vehicle_comparables(vin: str, request: Request) -> s.ComparablesResponse:
    st = state(request)
    car = _car(st, vin)
    level, comps = comparables(st.features, vin)
    comps = comps.sort_values("list_price")
    return s.ComparablesResponse(
        vin=vin,
        level=level,
        level_label=LEVEL_LABELS[level],
        count=len(comps),
        price_percentile=float(car["price_percentile"]),
        price_vs_median_pct=float(car["price_vs_median_pct"]),
        window_days=st.settings.comparables_window_days,
        comparables=[
            s.Comparable(
                vin=c["vin"],
                title=_title(c),
                year=int(c["year"]),
                mileage=int(c["mileage"]),
                list_price=float(c["list_price"]),
                store_id=c["store_id"],
                date_listed=c["date_listed"].date().isoformat(),
                sold=bool(c["sold"]),
                days=int(c["days_on_lot"]),
            )
            for c in comps.to_dict("records")
        ],
        note="Comparable cars listed within the window, shown as evidence for the price position. "
        "DwellWise does not suggest prices.",
    )


@app.get("/api/vehicles/{vin}/curve", response_model=s.SellCurve)
def sell_curve(vin: str, request: Request) -> s.SellCurve:
    """Chance of still being unsold by each day: as listed, after quick fixes, at benchmark."""
    st = state(request)
    car = _car(st, vin)
    last = int(max(120, 1.4 * float(car["days_on_lot"]), 1.6 * float(car["as_listed_days"])))
    days = np.arange(0, last + 1, 2)
    curves = {
        key: survival(np.full(days.size, np.log1p(float(car[col]))), st.model.sigma_log, days)
        for key, col in (
            ("as_listed", "as_listed_days"),
            ("with_fixes", "fixed_days"),
            ("benchmark", "expected_days"),
        )
    }
    return s.SellCurve(
        vin=vin,
        days_on_lot=int(car["days_on_lot"]),
        expected_days=round(float(car["expected_days"]), 1),
        aging_line_days=float(car["aging_line_days"]),
        as_listed_days=round(float(car["as_listed_days"]), 1),
        fixed_days=round(float(car["fixed_days"]), 1),
        points=[
            s.CurvePoint(day=int(d), **{k: round(float(v[i]), 4) for k, v in curves.items()})
            for i, d in enumerate(days)
        ],
        note="Chance the car is still unsold by each day, from the model's calibrated spread.",
    )


@app.post("/api/vehicles/{vin}/whatif", response_model=s.WhatIfResponse)
def whatif(vin: str, body: s.WhatIfRequest, request: Request) -> s.WhatIfResponse:
    st = state(request)
    car = _car(st, vin)
    try:
        return simulate(st.model, st.car_frame(vin), car, body)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None


@app.post("/api/vehicles/{vin}/rewrite", response_model=s.RewriteResponse)
async def rewrite(vin: str, request: Request) -> s.RewriteResponse:
    st = state(request)
    car = _car(st, vin)
    draft, source = await draft_description(car, st.settings)
    return s.RewriteResponse(
        vin=vin,
        draft=draft,
        source="llm" if source == "llm" else "template",
        llm_enabled=llm_enabled(st.settings),
        note="Draft for a person to check and edit. Bracketed lines are gaps to fill in.",
    )


@app.get("/api/stores", response_model=list[s.StoreSummary])
def stores(request: Request) -> list[s.StoreSummary]:
    lot = state(request).lot
    out = []
    for store_id, name in STORES.items():
        cars = lot.loc[lot["store_id"] == store_id]
        flagged = cars.loc[cars["status"] != Status.ON_TRACK]
        cause_days = {
            f: round(float(flagged[f"contrib_{f}"].clip(lower=0).sum()), 1) for f in FACTORS
        }
        top = max(cause_days, key=lambda f: cause_days[f]) if flagged.size else None
        out.append(
            s.StoreSummary(
                store_id=store_id,
                name=name,
                on_lot=len(cars),
                aging=int((cars["status"] == Status.AGING).sum()),
                watch=int((cars["status"] == Status.WATCH).sum()),
                at_risk=int(cars["at_risk"].sum()),
                avg_gap_days=round(float(cars["gap_days"].clip(lower=0).mean()), 1)
                if len(cars)
                else 0.0,
                top_cause=cast(s.FactorName | None, top),
                top_cause_label=FACTOR_LABELS[top] if top else None,
                cause_days=cause_days,
            )
        )
    return out


@app.get("/api/fixes", response_model=s.FixQueue)
def fix_queue(
    request: Request,
    store: Annotated[str | None, Query()] = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 100,
) -> s.FixQueue:
    st = state(request)
    info = st.lot.set_index("vin")
    actions = st.actions.loc[st.actions["days_saved"] >= 1]
    if store:
        actions = actions.loc[actions["vin"].map(info["store_id"]) == store]
    actions = actions.sort_values(["priority", "days_saved"], ascending=False)
    items = [
        s.QueueItem(
            vin=r["vin"],
            vehicle=_title(info.loc[r["vin"]].to_dict()),
            store_id=str(info.at[r["vin"], "store_id"]),
            status=info.at[r["vin"], "status"].value,
            key=r["key"],
            factor=r["factor"],
            title=r["title"],
            effort=r["effort"],
            days_saved=r["days_saved"],
            priority=r["priority"],
            days_on_lot=int(info.at[r["vin"], "days_on_lot"]),
            gap_days=round(float(info.at[r["vin"], "gap_days"]), 1),
        )
        for r in actions.head(limit).to_dict("records")
    ]
    lot = st.lot if not store else st.lot.loc[st.lot["store_id"] == store]
    return s.FixQueue(
        total_days_recoverable=round(float(lot["days_recoverable"].sum()), 0), items=items
    )


@app.get("/api/insights", response_model=list[s.InsightOut])
def insights(request: Request) -> list[s.InsightOut]:
    return [s.InsightOut(**i.__dict__) for i in lot_insights(state(request))]


@app.get("/api/vehicles/{vin}/peers")
def vehicle_peers(vin: str, request: Request) -> dict[str, Any]:
    st = state(request)
    return peer_story(st, _car(st, vin))


@app.post("/api/ask", response_model=s.AskResponse)
async def ask(body: s.AskRequest, request: Request) -> dict[str, Any]:
    st = state(request)
    ans = await answer_with_llm(st, answer_question(st, body.question))
    return ask_dict(ans, st)


@app.get("/api/model/metrics")
def model_metrics(request: Request) -> dict[str, Any]:
    st = state(request)
    return {
        **st.model.metrics,
        "startup": st.timings,
        "thresholds": {
            "aging_ratio": st.settings.aging_ratio,
            "aging_min_gap_days": st.settings.aging_min_gap_days,
            "watch_ratio": st.settings.watch_ratio,
        },
    }


@app.post("/api/photos/score", response_model=s.PhotoScoreResponse)
async def photo_score(
    files: Annotated[list[UploadFile], File(description="Listing photos (JPEG or PNG)")],
    angles: Annotated[int, Query(ge=0, le=len(ANGLES))] = 0,
) -> s.PhotoScoreResponse:
    if not files or len(files) > MAX_PHOTOS:
        raise HTTPException(422, f"Send between 1 and {MAX_PHOTOS} photos.")
    metrics, out = [], []
    for upload in files:
        raw = await upload.read(MAX_PHOTO_BYTES + 1)
        if len(raw) > MAX_PHOTO_BYTES:
            raise HTTPException(413, f"{upload.filename} is larger than 12 MB.")
        try:
            image = Image.open(io.BytesIO(raw))
            image.load()
        except (UnidentifiedImageError, OSError):
            raise HTTPException(422, f"{upload.filename} is not a readable image.") from None
        m = analyze_image(image)
        metrics.append(m)
        out.append(s.PhotoMetricsOut(filename=upload.filename or "photo", **m.__dict__))
    n = len(metrics)
    dark = sum(m.is_dark for m in metrics)
    blurry = sum(m.is_blurry for m in metrics)
    tips = []
    if n < 25:
        tips.append(f"Add {25 - n} more photos to reach 25.")
    if dark:
        tips.append(
            f"Reshoot {dark} dark photo{'s' if dark > 1 else ''} in daylight or open shade."
        )
    if blurry:
        tips.append(f"Reshoot {blurry} blurry photo{'s' if blurry > 1 else ''} with a steady hand.")
    return s.PhotoScoreResponse(
        count=n,
        photo_score=score_photo_set(metrics, angles),
        share_dark=round(dark / n, 3),
        share_blurry=round(blurry / n, 3),
        photos=out,
        tips=tips,
    )


# ---------- Impact evidence ----------


@app.get("/api/impact")
def impact_evidence(request: Request) -> dict[str, Any]:
    from app.services.impact import impact

    return impact(state(request).features)


# ---------- Bring your own inventory ----------

MAX_IMPORT_BYTES = 25 * 1024 * 1024
MIN_SOLD_ROWS = 300


def _dataset(st: AppState) -> dict[str, Any]:
    f = st.features
    return {
        "source": "upload" if st.settings.data_path == st.settings.upload_path else "sample",
        "file": st.settings.data_path.name,
        "rows": len(f),
        "sold": int(f["sold"].astype(bool).sum()),
        "on_lot": len(st.lot),
        "stores": sorted(f["store_id"].astype(str).unique().tolist()),
        "synthetic": bool(f["is_synthetic"].astype(bool).all()),
        # "kaggle" when the cars on the lot are real Kaggle listings (sold history stays sample).
        "lot_source": "kaggle"
        if "source" in st.lot and (st.lot["source"] == "kaggle").all()
        else "sample",
        "as_of_date": st.settings.as_of_date.isoformat(),
        "warnings": st.warnings,
    }


@app.get("/api/dataset")
def dataset(request: Request) -> dict[str, Any]:
    return _dataset(state(request))


@app.get("/api/import/template")
def import_template(request: Request) -> Response:
    """The required columns plus three example rows from the current data."""
    from app.data.loader import REQUIRED_COLUMNS

    cols = [*REQUIRED_COLUMNS, "days_to_sell", *(f"angle_{a}" for a in ANGLES)]
    src = state(request).features
    sample = src.loc[:, [c for c in cols if c in src.columns]].head(3).copy()
    sample["date_listed"] = pd.to_datetime(sample["date_listed"]).dt.date.astype(str)
    return Response(
        content=sample.to_csv(index=False),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="dwellwise-template.csv"'},
    )


def _validate(raw: bytes) -> tuple[pd.DataFrame | None, list[str], list[str]]:
    """Return the cleaned frame (or None), blocking errors and non-blocking warnings."""
    from app.data.catalog import MODELS_BY_NAME
    from app.data.loader import SchemaError, clean

    errors: list[str] = []
    try:
        frame = pd.read_csv(io.BytesIO(raw))
    except (pd.errors.ParserError, pd.errors.EmptyDataError, UnicodeDecodeError) as exc:
        return None, [f"Could not read the file as CSV: {exc}"], []
    if frame.empty:
        return None, ["The file has a header but no rows."], []
    try:
        loaded = clean(frame)
    except SchemaError as exc:
        return None, [f"{exc}. Download the template to see every required column."], []
    df, warnings = loaded.frame, list(loaded.warnings)

    bad_store = sorted(set(df["store_id"].astype(str)) - set(STORES))
    if bad_store:
        errors.append(
            f"Unknown store_id values: {', '.join(bad_store[:6])}. Use {', '.join(sorted(STORES))}."
        )
    for col in ("year", "photo_count", "description_length", "features_count", "days_on_lot"):
        n = int(df[col].isna().sum())
        if n:
            errors.append(f"{n} rows have a missing or non-numeric {col}.")
    sold = df["sold"].astype(bool)
    n_sold = int((sold & df["days_to_sell"].notna()).sum())
    if n_sold < MIN_SOLD_ROWS:
        errors.append(
            f"Only {n_sold} sold rows with days_to_sell; at least {MIN_SOLD_ROWS} are needed to"
            " train the model."
        )
    if int((~sold).sum()) == 0:
        errors.append("No unsold rows (sold = false), so there is no lot to analyse.")
    unknown = sorted(set(df["make_model"].astype(str)) - set(MODELS_BY_NAME))
    if unknown:
        warnings.append(
            f"{len(unknown)} models are outside the built-in catalog (for example"
            f" {', '.join(unknown[:3])}); they are predicted without model-specific history."
        )
    return (None if errors else df), errors, warnings


@app.post("/api/import")
async def import_inventory(
    request: Request,
    file: Annotated[UploadFile, File(description="Inventory CSV in the template format")],
    dry_run: Annotated[bool, Query()] = False,
) -> dict[str, Any]:
    raw = await file.read(MAX_IMPORT_BYTES + 1)
    if len(raw) > MAX_IMPORT_BYTES:
        raise HTTPException(413, "The file is larger than 25 MB.")
    df, errors, warnings = _validate(raw)
    if df is None:
        return {"ok": False, "errors": errors, "warnings": warnings, "rows": None}
    rows = {
        "total": len(df),
        "sold": int(df["sold"].astype(bool).sum()),
        "on_lot": int((~df["sold"].astype(bool)).sum()),
    }
    if dry_run:
        return {"ok": True, "applied": False, "errors": [], "warnings": warnings, "rows": rows}
    upload = get_settings().upload_path
    upload.parent.mkdir(parents=True, exist_ok=True)
    upload.write_bytes(raw)
    settings = get_settings().model_copy(update={"data_path": upload})
    request.app.state.dws = await run_in_threadpool(build_state, settings)
    return {
        "ok": True,
        "applied": True,
        "errors": [],
        "warnings": warnings,
        "rows": rows,
        "dataset": _dataset(state(request)),
    }


@app.post("/api/import/reset")
async def import_reset(request: Request) -> dict[str, Any]:
    request.app.state.dws = await run_in_threadpool(build_state, get_settings())
    return _dataset(state(request))


@app.get("/api/outlook")
def outlook_daily(
    request: Request, days: Annotated[int, Query(ge=1, le=60)] = 30
) -> dict[str, Any]:
    """Expected cars aging on each of the next ``days`` days, as listed and with quick fixes."""
    st = state(request)
    lot, sigma = st.lot, st.model.sigma_log
    now = int((lot["status"] == Status.AGING).sum())
    points = [
        {
            "day": d,
            "as_listed": round(now + outlook(lot, sigma, d, "as_listed_days"), 1),
            "with_fixes": round(now + outlook(lot, sigma, d, "fixed_days"), 1),
        }
        for d in range(days + 1)
    ]
    return {"aging_now": now, "as_of_date": st.settings.as_of_date.isoformat(), "points": points}


# ---------- Photo first: identify any car, then real-market context ----------


@app.post("/api/identify")
async def identify_car(
    file: Annotated[UploadFile, File(description="A photo of the car (JPEG or PNG)")],
) -> dict[str, Any]:
    """Which car is in the photo (via the local recognizer) plus the photo quality check."""
    import httpx

    raw = await file.read(MAX_PHOTO_BYTES + 1)
    if len(raw) > MAX_PHOTO_BYTES:
        raise HTTPException(413, f"{file.filename} is larger than 12 MB.")
    try:
        image = Image.open(io.BytesIO(raw))
        image.load()
    except (UnidentifiedImageError, OSError):
        raise HTTPException(422, f"{file.filename} is not a readable image.") from None
    quality = analyze_image(image)
    settings = get_settings()
    try:
        async with httpx.AsyncClient(timeout=60) as client:
            r = await client.post(
                f"{settings.recognizer_url}/identify",
                files={
                    "file": (file.filename or "photo.jpg", raw, file.content_type or "image/jpeg")
                },
            )
    except httpx.HTTPError:
        raise HTTPException(
            503,
            "The photo recognizer is not running. Start it with run_recognizer.cmd and try again.",
        ) from None
    if r.status_code != 200:
        raise HTTPException(r.status_code, r.json().get("detail", "Recognition failed."))
    return {**r.json(), "quality": quality.__dict__}


@app.get("/api/market")
def market(
    make_model: Annotated[str, Query(min_length=2, max_length=80)],
    year: Annotated[int | None, Query(ge=1950, le=2030)] = None,
    mileage: Annotated[float | None, Query(ge=0, le=1_000_000)] = None,
    price: Annotated[float | None, Query(gt=0, le=10_000_000)] = None,
) -> dict[str, Any]:
    """Similar real listings for any make and model. Price, if given, is placed, never advised."""
    from app.services.market import available, market_context

    settings = get_settings()
    if not available(settings.kaggle_dir):
        raise HTTPException(503, "Market data not found. Run scripts/kaggle_convert.py first.")
    body = market_context(settings.kaggle_dir, make_model, year, mileage, price)
    if body["found"] == 0:
        raise HTTPException(404, f"No listings for {make_model} in the market data.")
    return body
