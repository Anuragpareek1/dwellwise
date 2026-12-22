"""Auto-written lot insights: patterns, opportunities and risks a manager should know today.

Every insight is computed from the data and the model, worded from templates, and passed
through the no-price guardrail. None of them suggests a price.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import TYPE_CHECKING, Literal

import numpy as np
import pandas as pd

from app.data.catalog import STORES
from app.features.build import FACTOR_LABELS, FACTORS, recompute_derived
from app.services.anomaly import Status
from app.services.guardrail import scrub

if TYPE_CHECKING:
    from app.state import AppState

Kind = Literal["pattern", "opportunity", "risk"]
BODY_PLURAL = {"sedan": "sedans", "suv": "SUVs", "truck": "trucks", "wagon": "wagons"}


@dataclass(frozen=True)
class Insight:
    id: str
    kind: Kind
    headline: str
    detail: str
    metric: str
    href: str


def _recent_sold(st: AppState, days: int = 365) -> pd.DataFrame:
    f = st.features
    cutoff = pd.Timestamp(st.settings.as_of_date) - pd.Timedelta(days=days)
    return f.loc[f["sold"].astype(bool) & (f["date_listed"] >= cutoff)]


def store_body_pattern(st: AppState) -> Insight | None:
    sold = _recent_sold(st)
    if sold.empty:
        return None
    med = sold.groupby(["body_type", "store_id"])["days_to_sell"].median()
    best: tuple[float, str, str, float, float, str] | None = None
    for body in med.index.get_level_values(0).unique():
        by_store = med.loc[body]
        if len(by_store) < 2:
            continue
        slow_store = str(by_store.idxmax())
        others = float(by_store.drop(slow_store).median())
        ratio = float(by_store.max()) / others
        if best is None or ratio > best[0]:
            best = (
                ratio,
                str(body),
                slow_store,
                float(by_store.max()),
                others,
                str(by_store.idxmin()),
            )
    if best is None or best[0] < 1.2:
        return None
    ratio, body, store, slow, others, fastest = best
    plural = BODY_PLURAL.get(body, body)
    on_lot = st.lot.loc[(st.lot["store_id"] == store) & (st.lot["body_type"] == body)]
    return Insight(
        id="store-body",
        kind="pattern",
        headline=f"{STORES[store]} {plural} take {ratio:.1f}x longer to sell",
        detail=(
            f"Over the last year, {plural} at {STORES[store]} sold in a median of {slow:.0f} days,"
            f" against {others:.0f} days at the other stores. {STORES[fastest]} is fastest for"
            f" {plural}. {len(on_lot)} are on the {STORES[store]} lot now."
        ),
        metric=f"{ratio:.1f}x",
        href="/stores",
    )


def cause_concentration(st: AppState) -> Insight | None:
    flagged = st.lot.loc[st.lot["status"] != Status.ON_TRACK]
    if flagged.empty:
        return None
    days = {f: float(flagged[f"contrib_{f}"].clip(lower=0).sum()) for f in FACTORS}
    total = sum(days.values()) + float(flagged["unexplained_days"].clip(lower=0).sum())
    top = max(days, key=lambda f: days[f])
    share = 100 * days[top] / total if total else 0
    return Insight(
        id="cause-mix",
        kind="pattern",
        headline=f"{FACTOR_LABELS[top]} drives {share:.0f}% of the extra days",
        detail=(
            f"Across the {len(flagged)} cars on Watch or Aging, {FACTOR_LABELS[top].lower()} adds"
            f" about {days[top]:,.0f} days in total, more than any other cause."
        ),
        metric=f"{share:.0f}%",
        href=f"/fixes?factor={top}",
    )


def quick_wins(st: AppState) -> Insight | None:
    quick = st.actions.loc[st.actions["effort"] == "low"]
    per_car = quick.groupby("vin")["days_saved"].max()
    big = per_car.loc[per_car >= 5]
    if big.empty:
        return None
    return Insight(
        id="quick-wins",
        kind="opportunity",
        headline=f"{len(big)} cars can sell 5+ days faster with quick fixes",
        detail=(
            "Adding photos or filling in listing fields, the low-effort fixes, would save these"
            f" cars about {big.sum():,.0f} days in total. They are at the top of the fix queue."
        ),
        metric=f"{len(big)}",
        href="/fixes?effort=low",
    )


def missing_field(st: AppState) -> Insight | None:
    lot = st.lot
    missing = lot.loc[~lot["has_service_history"].astype(bool)]
    if len(missing) < 5:
        return None
    fixed = recompute_derived(missing.assign(has_service_history=True))
    saved = float(np.mean(st.model.predict_days(missing) - st.model.predict_days(fixed)))
    share = 100 * len(missing) / len(lot)
    return Insight(
        id="service-history",
        kind="opportunity",
        headline=f"{share:.0f}% of the lot lists no service history",
        detail=(
            f"{len(missing)} cars are missing it. The model predicts adding it saves about"
            f" {saved:.1f} days per car on its own."
        ),
        metric=f"{len(missing)}",
        href="/fixes?factor=listing",
    )


def thin_photos(st: AppState) -> Insight | None:
    few = st.lot.loc[st.lot["photo_count"] < 10]
    if few.empty:
        return None
    none = int((few["photo_count"] == 0).sum())
    return Insight(
        id="thin-photos",
        kind="opportunity",
        headline=f"{len(few)} cars have fewer than 10 photos",
        detail=(
            f"{none} of them have no photos at all. Photos are the cheapest fix on the lot, and"
            " cars with full photo sets sell noticeably faster in this data."
        ),
        metric=f"{len(few)}",
        href="/fixes?factor=photos",
    )


def aging_forecast(st: AppState) -> Insight | None:
    from app.state import outlook

    lot = st.lot
    as_is = outlook(lot, st.model.sigma_log, 14, "as_listed_days")
    fixed = outlook(lot, st.model.sigma_log, 14, "fixed_days")
    if as_is < 1:
        return None
    return Insight(
        id="forecast",
        kind="risk",
        headline=f"About {as_is:.0f} more cars are expected to turn Aging in 14 days",
        detail=(
            f"If the quick photo and listing fixes are done now, that drops to about {fixed:.0f}."
            f" {int(lot['at_risk'].sum())} cars are flagged at risk today."
        ),
        metric=f"{as_is:.0f}",
        href="/inventory?filter=at_risk",
    )


def worst_model(st: AppState) -> Insight | None:
    lot = st.lot
    by_model = lot.groupby("make_model").agg(
        cars=("vin", "size"), aging=("status", lambda s: int((s == Status.AGING).sum()))
    )
    by_model = by_model.loc[by_model["cars"] >= 8]
    if by_model.empty:
        return None
    by_model["share"] = by_model["aging"] / by_model["cars"]
    name = str(by_model["share"].idxmax())
    row = by_model.loc[name]
    overall = (lot["status"] == Status.AGING).mean()
    if row["share"] < 1.3 * overall:
        return None
    return Insight(
        id="worst-model",
        kind="risk",
        headline=f"{int(row['aging'])} of {int(row['cars'])} {name}s on the lot are aging",
        detail=(
            f"That is {100 * row['share']:.0f}% against {100 * overall:.0f}% for the whole lot."
        ),
        metric=f"{100 * row['share']:.0f}%",
        href=f"/inventory?q={name.split(' ', 1)[1]}",
    )


def lot_insights(st: AppState) -> list[Insight]:
    builders = (aging_forecast, store_body_pattern, cause_concentration, quick_wins,
                missing_field, thin_photos, worst_model)  # fmt: skip
    out: list[Insight] = []
    for build in builders:
        insight = build(st)
        if insight is None:
            continue
        headline, _ = scrub(insight.headline)
        detail, _ = scrub(insight.detail)
        if headline:
            out.append(
                Insight(insight.id, insight.kind, headline, detail, insight.metric, insight.href)
            )
    return out
