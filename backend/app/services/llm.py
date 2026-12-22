"""Listing description draft (requirement R15).

Works offline: with no LLM configured, a deterministic template builds the draft from the
listing's own fields. With ``LLM_PROVIDER`` set to ``groq`` or ``ollama`` (both speak the
OpenAI chat-completions format), the model is asked for a fuller draft. Either way the text
passes the no-price guardrail, and any failure falls back to the template.
"""

from __future__ import annotations

from typing import Any

import httpx

from app.config import Settings
from app.services.guardrail import scrub

BODY_HIGHLIGHTS = {
    "sedan": "comfortable daily driving, easy parking and good fuel economy",
    "suv": "a roomy cabin, flexible cargo space and a commanding view of the road",
    "truck": "real towing and hauling ability with a durable bed",
    "wagon": "car-like handling with SUV-like cargo space",
}

SYSTEM_PROMPT = (
    "You write used-car listing descriptions for a dealer. Use only the facts given. "
    "Never mention price, cost, payments, discounts, deals or any money amount. "
    "Write 120 to 180 words in plain, friendly English. No headings, no emojis."
)


def template_draft(car: dict[str, Any]) -> str:
    title = f"{int(car['year'])} {car['make']} {car['model']}"
    lines = [
        f"This {title} has {int(car['mileage']):,} miles and offers"
        f" {BODY_HIGHLIGHTS.get(str(car['body_type']), 'a practical, well-kept package')}.",
    ]
    if car.get("has_service_history"):
        lines.append("Service records are available, so you can see how it has been cared for.")
    else:
        lines.append("[Add the service history here: dates and work done.]")
    if car.get("has_history_report"):
        lines.append("A vehicle history report is included with the listing.")
    else:
        lines.append("[Attach the vehicle history report and mention it here.]")
    lines.append(
        "[List at least 8 features, for example safety systems, infotainment, seats and wheels.]"
        if int(car["features_count"]) < 8
        else f"It comes with {int(car['features_count'])} listed features."
    )
    if not car.get("has_trim"):
        lines.append("[State the exact trim level.]")
    if not car.get("has_colors"):
        lines.append("[State the exterior and interior colours.]")
    lines.append("Contact the store to book a test drive or ask for more photos.")
    return " ".join(lines)


def _facts(car: dict[str, Any]) -> str:
    keys = (
        "year",
        "make",
        "model",
        "body_type",
        "mileage",
        "features_count",
        "has_trim",
        "has_service_history",
        "has_history_report",
        "has_colors",
    )
    return "\n".join(f"{k}: {car[k]}" for k in keys)


async def draft_description(car: dict[str, Any], settings: Settings) -> tuple[str, str]:
    """Return (draft, source)."""
    template = scrub(template_draft(car))[0]
    if settings.llm_provider not in {"groq", "ollama"} or not settings.llm_base_url:
        return template, "template"
    headers = {"Authorization": f"Bearer {settings.llm_api_key}"} if settings.llm_api_key else {}
    body = {
        "model": settings.llm_model,
        "temperature": 0.4,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": f"Facts:\n{_facts(car)}"},
        ],
    }
    url = settings.llm_base_url.rstrip("/") + "/chat/completions"
    try:
        async with httpx.AsyncClient(timeout=settings.llm_timeout_seconds) as client:
            resp = await client.post(url, json=body, headers=headers)
            resp.raise_for_status()
            text = str(resp.json()["choices"][0]["message"]["content"])
    except (httpx.HTTPError, KeyError, IndexError, ValueError):
        return template, "template"
    clean, _ = scrub(text)
    return (clean, "llm") if clean else (template, "template")


def llm_enabled(settings: Settings) -> bool:
    return settings.llm_provider in {"groq", "ollama"} and bool(settings.llm_base_url)
