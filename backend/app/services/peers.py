"""Similar-car stories: how cars like this one sold, fast and slow (no prices)."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

import pandas as pd

from app.data.catalog import STORES
from app.services.guardrail import scrub

if TYPE_CHECKING:
    from app.state import AppState

ATTRS = {
    "photo_count": "photos",
    "photo_score": "photo score",
    "completeness_score": "listing completeness",
    "description_length": "description length",
    "features_count": "listed features",
}
MIN_PEERS = 12


def sold_peers(st: AppState, car: dict[str, Any]) -> tuple[str, pd.DataFrame]:
    f = st.features
    cutoff = pd.Timestamp(st.settings.as_of_date) - pd.Timedelta(days=365)
    base = f["sold"].astype(bool) & (f["date_listed"] >= cutoff) & (f["vin"] != car["vin"])
    near = (f["year"] - car["year"]).abs() <= 2
    same_model = base & near & (f["make_model"] == car["make_model"])
    if int(same_model.sum()) >= MIN_PEERS:
        return f"{car['make_model']}s from {int(car['year']) - 2} to {int(car['year']) + 2}", f.loc[
            same_model
        ]
    body = base & near & (f["body_type"] == car["body_type"])
    return f"{car['body_type']}s from {int(car['year']) - 2} to {int(car['year']) + 2}", f.loc[body]


def _profile(rows: pd.DataFrame) -> dict[str, float]:
    out = {k: round(float(rows[k].mean()), 1) for k in ATTRS}
    out["service_history_pct"] = round(100 * float(rows["has_service_history"].mean()), 0)
    out["history_report_pct"] = round(100 * float(rows["has_history_report"].mean()), 0)
    out["days"] = round(float(rows["days_to_sell"].mean()), 1)
    return out


def peer_story(st: AppState, car: dict[str, Any]) -> dict[str, Any]:
    label, peers = sold_peers(st, car)
    if len(peers) < 6:
        return {"available": False, "label": label, "count": len(peers)}
    q1, q3 = peers["days_to_sell"].quantile([0.25, 0.75])
    fast = peers.loc[peers["days_to_sell"] <= q1]
    slow = peers.loc[peers["days_to_sell"] >= q3]
    fast_p, slow_p = _profile(fast), _profile(slow)
    this = {k: round(float(car[k]), 1) for k in ATTRS}
    this["service_history_pct"] = 100.0 if car["has_service_history"] else 0.0
    this["history_report_pct"] = 100.0 if car["has_history_report"] else 0.0
    this["days"] = round(float(car["days_on_lot"]), 1)

    lines: list[str] = [
        f"The fastest quarter of {len(peers)} similar sold cars ({label}) sold in about"
        f" {fast_p['days']:.0f} days; the slowest quarter took about {slow_p['days']:.0f}."
    ]
    if this["photo_count"] < fast_p["photo_count"] - 3:
        lines.append(
            f"Fast sellers had about {fast_p['photo_count']:.0f} photos; this car has"
            f" {this['photo_count']:.0f}."
        )
    if this["completeness_score"] < fast_p["completeness_score"] - 10:
        lines.append(
            f"Their listings averaged {fast_p['completeness_score']:.0f}/100 for completeness;"
            f" this one is {this['completeness_score']:.0f}/100."
        )
    if not car["has_service_history"] and fast_p["service_history_pct"] >= 60:
        lines.append(
            f"{fast_p['service_history_pct']:.0f}% of them listed service history;"
            " this car does not."
        )
    if len(lines) == 1:
        lines.append("This listing already looks like the fast sellers on photos and details.")

    examples = [
        {
            "vin": r["vin"], "title": f"{int(r['year'])} {r['make']} {r['model']}",
            "store": STORES.get(str(r["store_id"]), str(r["store_id"])),
            "days": int(r["days_to_sell"]), "photo_count": int(r["photo_count"]),
            "completeness_score": float(r["completeness_score"]), "mileage": int(r["mileage"]),
        }
        for r in fast.sort_values("days_to_sell").head(4).to_dict("records")
    ]  # fmt: skip
    return {
        "available": True,
        "label": label,
        "count": len(peers),
        "story": [t for t in (scrub(line)[0] for line in lines) if t],
        "fast": fast_p,
        "slow": slow_p,
        "this": this,
        "examples": examples,
    }
