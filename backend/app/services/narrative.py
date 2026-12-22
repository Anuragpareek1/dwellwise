"""Plain-language explanation and the price note (requirements R7 and R8).

Every sentence passes through the no-price guardrail before it leaves this module.
"""

from __future__ import annotations

from typing import Any

from app.data.catalog import STORES
from app.features.build import FACTOR_LABELS, FACTORS
from app.services.anomaly import Status
from app.services.guardrail import scrub

MIN_CAUSE_DAYS = 2.0


def _plural(n: int, word: str) -> str:
    return f"{n} {word}" + ("" if n == 1 else "s")


def factor_detail(factor: str, car: dict[str, Any]) -> str:
    if factor == "photos":
        if int(car["photo_count"]) == 0:
            return "no photos at all"
        return (
            f"photo score {car['photo_score']:.0f}/100, {_plural(int(car['photo_count']), 'photo')}"
        )
    if factor == "listing":
        return f"{car['completeness_score']:.0f}/100"
    if factor == "price":
        return price_position_phrase(car)
    best = str(car["best_store"])
    body = {"suv": "SUVs"}.get(str(car["body_type"]), f"{car['body_type']}s")
    if float(car["contrib_store"]) > 0:
        fastest = STORES.get(best, best)
        return f"this store sells {body} slower than a typical store; {fastest} is fastest"
    return f"this store suits {body} well"


def price_position_phrase(car: dict[str, Any]) -> str:
    """Position only. Never a price, an amount or a direction to move it."""
    pct = float(car["price_percentile_adj"])
    n = int(car["comps_count"])
    tail = "after allowing for mileage and age"
    if pct >= 99.5:
        return f"priced above all {n} similar cars {tail}"
    if pct <= 0.5:
        return f"priced below all {n} similar cars {tail}"
    if pct >= 50:
        return f"priced above {pct:.0f}% of {n} similar cars {tail}"
    return f"priced below {100 - pct:.0f}% of {n} similar cars {tail}"


def ranked_causes(car: dict[str, Any]) -> list[tuple[str, float]]:
    contribs = [(f, float(car[f"contrib_{f}"])) for f in FACTORS]
    explained = max(0.0, float(car["as_listed_days"]) - float(car["expected_days"]))
    floor = max(MIN_CAUSE_DAYS, 0.1 * explained)
    return sorted([c for c in contribs if c[1] >= floor], key=lambda c: -c[1])


def _join(parts: list[str]) -> str:
    if len(parts) <= 1:
        return "".join(parts)
    return ", ".join(parts[:-1]) + " and " + parts[-1]


def explanation(car: dict[str, Any]) -> str:
    days = round(float(car["days_on_lot"]))
    expected = round(float(car["expected_days"]))
    gap = days - expected
    status = Status(car["status"])
    causes = ranked_causes(car)
    cause_text = _join(
        [f"{FACTOR_LABELS[f].lower()} ({factor_detail(f, car)})" for f, _ in causes[:2]]
    )
    sentences: list[str] = []
    if status == Status.ON_TRACK:
        sentences.append(
            f"This car has been on the lot {_plural(days, 'day')}, within the {expected} days"
            " expected for a well-presented, market-positioned car like it."
        )
    else:
        sentences.append(
            f"This car has been on the lot {days} days, {_plural(gap, 'day')} past the"
            f" {expected} days expected for a well-presented, market-positioned car like it."
        )
        if causes:
            lead = "The main cause is" if len(causes) == 1 else "The main causes are"
            sentences.append(f"{lead} {cause_text}.")
        else:
            sentences.append(
                "The listing, photos, price position and store all look close to best practice."
            )
        unexplained = round(float(car["unexplained_days"]))
        if unexplained >= max(5, 0.25 * gap):
            sentences.append(
                f"About {unexplained} of the extra days are not explained by the listing,"
                " photos, price position or store, so slow demand or something not recorded"
                " is also at play."
            )
    if status != Status.AGING and car.get("at_risk") and causes:
        sentences.append(
            f"As listed it is predicted to take about {round(float(car['as_listed_days']))}"
            f" days, mainly because of {cause_text}, so it is at risk of aging"
            f" (about a {round(float(car['aging_risk_pct']))}% chance)."
        )
    text, _ = scrub(" ".join(sentences))
    return text


def price_note(car: dict[str, Any]) -> str:
    text, _ = scrub(
        f"Price position: {price_position_phrase(car)}. This is context only; DwellWise does not"
        " suggest prices."
    )
    return text
