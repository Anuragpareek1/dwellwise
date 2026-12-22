""" "Ask about your lot": plain-English questions answered offline from the data.

A small rule-based parser picks out the intent (count, list, why, store comparison, what to fix
first) and the filters (status, store, body type, model, photos). Answers are worded from
templates. If nothing matches and an LLM is configured, it may answer from a short fact sheet;
the answer still passes the no-price guardrail. Price questions get a fixed, honest reply.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Any

import httpx
import pandas as pd

from app.data.catalog import MODELS, STORES
from app.features.build import FACTOR_LABELS, FACTORS
from app.services.anomaly import Status
from app.services.guardrail import scrub
from app.services.llm import llm_enabled
from app.services.narrative import explanation

if TYPE_CHECKING:
    from app.state import AppState

EXAMPLES = (
    "What should I fix first today?",
    "How many SUVs are aging at Lakeside?",
    "Why are Camrys aging?",
    "Which store is slowest for trucks?",
    "Show cars with no photos",
    "Which cars are at risk?",
)
BODY_WORDS = {
    "sedan": "sedan", "sedans": "sedan", "suv": "suv", "suvs": "suv", "truck": "truck",
    "trucks": "truck", "pickup": "truck", "pickups": "truck", "wagon": "wagon", "wagons": "wagon",
}  # fmt: skip
PRICE_WORDS = re.compile(
    r"\b(price|prices|pricing|priced|cheaper|discount|markdown|reprice|cost|\$)", re.I
)


@dataclass
class Answer:
    question: str
    intent: str
    answer: str
    vins: list[str] = field(default_factory=list)
    suggestions: list[str] = field(default_factory=list)
    source: str = "rules"


@dataclass
class Filters:
    status: Status | None = None
    at_risk: bool = False
    store: str | None = None
    body: str | None = None
    model: str | None = None
    few_photos: bool = False
    no_photos: bool = False
    words: list[str] = field(default_factory=list)

    def describe(self) -> str:
        parts = []
        if self.no_photos:
            parts.append("with no photos")
        elif self.few_photos:
            parts.append("with fewer than 10 photos")
        if self.store:
            parts.append(f"at {STORES[self.store]}")
        return " ".join(parts)

    def noun(self, count: int = 2) -> str:
        if self.model:
            base = self.model
        elif self.body:
            base = {"suv": "SUV"}.get(self.body, self.body)
        else:
            base = "car"
        return base if count == 1 else f"{base}s"


def parse_filters(q: str) -> Filters:
    text = q.lower()
    f = Filters()
    if re.search(r"\bat[- ]risk\b", text):
        f.at_risk = True
    elif re.search(r"\baging\b|\baged\b|\bold stock\b", text):
        f.status = Status.AGING
    elif re.search(r"\bwatch\b", text):
        f.status = Status.WATCH
    elif re.search(r"\bon track\b", text):
        f.status = Status.ON_TRACK
    for sid, name in STORES.items():
        if name.lower() in text or re.search(rf"\b{sid.lower()}\b", text):
            f.store = sid
    for word, body in BODY_WORDS.items():
        if re.search(rf"\b{word}\b", text):
            f.body = body
    for m in MODELS:
        if re.search(rf"\b{re.escape(m.model.lower())}s?\b", text):
            f.model = m.make_model
    if re.search(r"\bno photos?\b|\bwithout photos?\b|\bzero photos?\b", text):
        f.no_photos = True
    elif re.search(r"\b(few|low|missing|bad|weak) photos?\b|\bphotos?\b", text):
        f.few_photos = True
    return f


def apply(lot: pd.DataFrame, f: Filters) -> pd.DataFrame:
    out = lot
    if f.at_risk:
        out = out.loc[out["at_risk"]]
    if f.status is not None:
        out = out.loc[out["status"] == f.status]
    if f.store:
        out = out.loc[out["store_id"] == f.store]
    if f.body:
        out = out.loc[out["body_type"] == f.body]
    if f.model:
        out = out.loc[out["make_model"] == f.model]
    if f.no_photos:
        out = out.loc[out["photo_count"] == 0]
    elif f.few_photos:
        out = out.loc[out["photo_count"] < 10]
    return out.sort_values("gap_days", ascending=False)


def _status_word(f: Filters) -> str:
    if f.at_risk:
        return "at risk of aging"
    if f.status is None:
        return "on the lot"
    return {"aging": "aging", "watch": "on Watch", "on_track": "on track"}[f.status.value]


def _top_causes(cars: pd.DataFrame) -> list[tuple[str, float]]:
    days = {f: float(cars[f"contrib_{f}"].clip(lower=0).sum()) for f in FACTORS}
    total = sum(days.values()) or 1.0
    return sorted(((f, 100 * d / total) for f, d in days.items()), key=lambda x: -x[1])


def answer_question(st: AppState, question: str) -> Answer:
    q = question.strip()[:300]
    text = q.lower()
    lot = st.lot
    f = parse_filters(q)
    follow = [e for e in EXAMPLES if e.lower() != text][:3]

    if PRICE_WORDS.search(text):
        cars = apply(lot, f)
        return Answer(
            q, "price",
            "DwellWise doesn't suggest prices. It shows where each car's price sits among"
            " comparable cars, like for like, on the vehicle page, and focuses on the photo,"
            " listing and store fixes that don't touch price.",
            vins=list(cars["vin"].head(5)), suggestions=follow,
        )  # fmt: skip

    vin_match = re.search(r"\b(DW[A-Z0-9]{15})\b", q.upper())
    if vin_match:
        try:
            car = st.car(vin_match.group(1))
        except KeyError:
            return Answer(q, "vin", f"No car with VIN {vin_match.group(1)} is on the lot.")
        return Answer(q, "vin", explanation(car), vins=[str(car["vin"])], suggestions=follow)

    if re.search(r"\b(fix|do|start|work on)\b.*\b(first|today|now|next)\b|\bpriorit", text):
        queue = st.actions.loc[st.actions["days_saved"] >= 1].sort_values(
            ["priority", "days_saved"], ascending=False
        )
        if f.store:
            queue = queue.loc[queue["vin"].map(lot.set_index("vin")["store_id"]) == f.store]
        top = queue.head(5)
        if top.empty:
            return Answer(
                q, "plan", "Nothing on the lot needs a fix right now.", suggestions=follow
            )
        titles = lot.set_index("vin")
        lines = [
            f"{i + 1}. {r['title']} on the {int(titles.at[r['vin'], 'year'])}"
            f" {titles.at[r['vin'], 'make_model']} (about {r['days_saved']:.0f} days)"
            for i, r in enumerate(top.to_dict("records"))
        ]
        intro = "Start with these, ranked by days saved for the effort:\n"
        return Answer(
            q, "plan", intro + "\n".join(lines),
            vins=list(dict.fromkeys(top["vin"])), suggestions=follow,
        )  # fmt: skip

    if re.search(
        r"\b(slowest|fastest|best|worst)\b.*\bstores?\b|\bstores?\b.*\b(slowest|fastest)\b", text
    ):
        sold = st.features.loc[st.features["sold"].astype(bool)]
        cutoff = pd.Timestamp(st.settings.as_of_date) - pd.Timedelta(days=365)
        sold = sold.loc[sold["date_listed"] >= cutoff]
        if f.body:
            sold = sold.loc[sold["body_type"] == f.body]
        if f.model:
            sold = sold.loc[sold["make_model"] == f.model]
        med = sold.groupby("store_id")["days_to_sell"].median().sort_values()
        if med.empty:
            return Answer(q, "stores", "There isn't enough sales history to compare stores.")
        fastest, slowest = str(med.index[0]), str(med.index[-1])
        return Answer(
            q, "stores",
            f"Over the last year, {f.noun()} sold slowest at {STORES[slowest]} (median"
            f" {med.iloc[-1]:.0f} days) and fastest at {STORES[fastest]} (median"
            f" {med.iloc[0]:.0f} days). "
            + ", ".join(f"{STORES[str(s)]} {d:.0f}" for s, d in med.items()) + " days.",
            suggestions=follow,
        )  # fmt: skip

    cars = apply(lot, f)
    where = f.describe()
    scope = f"{f.noun()} {where}".strip()

    def scope_n(n: int) -> str:
        return f"{f.noun(n)} {where}".strip()

    if re.search(r"\bwhy\b", text):
        flagged = cars.loc[cars["status"] != Status.ON_TRACK] if not f.at_risk else cars
        if flagged.empty:
            return Answer(q, "why", f"No {scope} are running late right now.", suggestions=follow)
        causes = _top_causes(flagged)
        first, second = causes[0], causes[1]
        return Answer(
            q, "why",
            f"Across {len(flagged)} {scope_n(len(flagged))} on Watch or Aging, the extra days"
            f" come mostly from {FACTOR_LABELS[first[0]].lower()} ({first[1]:.0f}%) and"
            f" {FACTOR_LABELS[second[0]].lower()} ({second[1]:.0f}%).",
            vins=list(flagged["vin"].head(8)), suggestions=follow,
        )  # fmt: skip

    if re.search(r"\baverage\b|\bmean\b|\btypical\b", text):
        if cars.empty:
            return Answer(q, "average", f"There are no {scope} on the lot.", suggestions=follow)
        return Answer(
            q, "average",
            f"{len(cars)} {scope_n(len(cars))} {_status_word(f)}: on the lot"
            f" {cars['days_on_lot'].mean():.0f} days on average, against"
            f" {cars['expected_days'].mean():.0f} expected.",
            vins=list(cars["vin"].head(8)), suggestions=follow,
        )  # fmt: skip

    matched_filter = any((f.status, f.at_risk, f.store, f.body, f.model, f.few_photos, f.no_photos))
    if matched_filter or re.search(r"\bhow many\b|\bshow\b|\blist\b|\bwhich\b", text):
        if cars.empty:
            return Answer(q, "list", f"No {scope} are {_status_word(f)}.", suggestions=follow)
        extra = ""
        if f.status is None and not f.at_risk:
            counts = cars["status"].value_counts()
            extra = (
                f" {int(counts.get(Status.AGING, 0))} aging, {int(counts.get(Status.WATCH, 0))}"
                f" on Watch, {int(counts.get(Status.ON_TRACK, 0))} on track."
            )
        return Answer(
            q, "list",
            f"{len(cars)} {scope_n(len(cars))} {_status_word(f)}.{extra}"
            + (" The furthest past expected are listed below." if len(cars) > 1 else ""),
            vins=list(cars["vin"].head(8)), suggestions=follow,
        )  # fmt: skip

    return Answer(
        q,
        "help",
        "I can answer questions about the lot: how many cars are aging, why a model is slow,"
        " which store sells a body type fastest, and what to fix first.",
        suggestions=list(EXAMPLES[:4]),
    )


def fact_sheet(st: AppState) -> str:
    lot = st.lot
    counts = lot["status"].value_counts()
    causes = _top_causes(lot.loc[lot["status"] != Status.ON_TRACK])
    return (
        f"Cars on lot: {len(lot)}. Aging: {int(counts.get(Status.AGING, 0))}. Watch:"
        f" {int(counts.get(Status.WATCH, 0))}. At risk: {int(lot['at_risk'].sum())}."
        f" Main causes of extra days: "
        + ", ".join(f"{FACTOR_LABELS[c]} {p:.0f}%" for c, p in causes)
        + ". Stores: "
        + ", ".join(STORES.values())
        + "."
    )


async def answer_with_llm(st: AppState, ans: Answer) -> Answer:
    """Only for questions the rules could not place. Falls back silently."""
    s = st.settings
    if ans.intent != "help" or not llm_enabled(s):
        return ans
    body = {
        "model": s.llm_model,
        "temperature": 0.2,
        "messages": [
            {"role": "system", "content": "You answer a used-car manager's question about their lot"
             " in two sentences, using only the facts given. Never mention prices, discounts or"
             " money. If the facts don't answer it, say so."},
            {"role": "user", "content": f"Facts: {fact_sheet(st)}\nQuestion: {ans.question}"},
        ],
    }  # fmt: skip
    headers = {"Authorization": f"Bearer {s.llm_api_key}"} if s.llm_api_key else {}
    try:
        async with httpx.AsyncClient(timeout=s.llm_timeout_seconds) as client:
            resp = await client.post(s.llm_base_url.rstrip("/") + "/chat/completions", json=body,
                                     headers=headers)  # fmt: skip
            resp.raise_for_status()
            text = str(resp.json()["choices"][0]["message"]["content"])
    except (httpx.HTTPError, KeyError, IndexError, ValueError):
        return ans
    clean, _ = scrub(text)
    if not clean:
        return ans
    return Answer(ans.question, "llm", clean, suggestions=ans.suggestions, source="llm")


def to_dict(ans: Answer, st: AppState) -> dict[str, Any]:
    text = "\n".join(scrub(line)[0] for line in ans.answer.split("\n"))
    info = st.lot.set_index("vin")
    cars = [
        {
            "vin": v, "title": f"{int(info.at[v, 'year'])} {info.at[v, 'make_model']}",
            "body_type": str(info.at[v, "body_type"]), "status": info.at[v, "status"].value,
            "gap_days": round(float(info.at[v, "gap_days"]), 1),
            "store_name": STORES.get(str(info.at[v, "store_id"]), ""),
        }
        for v in ans.vins
        if v in info.index
    ]  # fmt: skip
    return {"question": ans.question, "intent": ans.intent, "answer": text, "cars": cars,
            "suggestions": ans.suggestions, "source": ans.source}  # fmt: skip
