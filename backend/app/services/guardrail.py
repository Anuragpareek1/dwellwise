"""The no-price guardrail (requirement R6 and the blueprint's edge cases).

DwellWise may say *where* a price sits among comparable cars. It must never propose a price, a
price change, a discount or an amount. This module is the last line of defence for any text the
app generates (templates and the optional LLM). The first lines are by design: the what-if
schema has no price field, and no response model has a "suggested price" field.
"""

from __future__ import annotations

import re
from collections.abc import Iterable
from typing import Any

CURRENCY = re.compile(
    r"(?:[$\u20b9\u20ac\u00a3]\s?\d)"
    r"|(?:\b(?:usd|inr|eur|gbp|rs\.?)\s?\d)"
    r"|(?:\b\d[\d,.]*\s?(?:k\s)?(?:dollars|rupees|bucks|lakh|lakhs)\b)",
    re.IGNORECASE,
)
ADVICE = re.compile(
    r"\b(?:reduce|lower|cut|drop|decrease|raise|increase|adjust|set|change|trim|slash)\w*\b"
    r"[^.!?\n]{0,30}\bprice\b"
    r"|\bprice\s+(?:cut|drop|reduction|decrease|change|adjustment|it\s+at|at\s+\d)"
    r"|\b(?:re-?pric\w*|mark\s?down\w*|discount\w*)\b"
    r"|\b(?:should|could)\s+be\s+(?:priced|listed)\b"
    r"|\blist\s+(?:it\s+)?(?:at|for)\s+\d"
    r"|\b(?:target|suggested|recommended|optimal|ideal|fair)\s+(?:list\s+)?price\b",
    re.IGNORECASE,
)
FORBIDDEN_KEYS = re.compile(
    r"(suggest\w*|recommend\w*|target|optimal|ideal|fair|new)_?(list_)?price", re.I
)
SENTENCE = re.compile(r"(?<=[.!?])\s+")


def contains_price_advice(text: str) -> bool:
    return bool(CURRENCY.search(text) or ADVICE.search(text))


def scrub(text: str) -> tuple[str, int]:
    """Drop every sentence that carries a price amount or price advice."""
    kept: list[str] = []
    removed = 0
    for line in text.splitlines(keepends=True):
        parts = SENTENCE.split(line)
        good = [p for p in parts if not contains_price_advice(p)]
        removed += len(parts) - len(good)
        if good:
            kept.append(" ".join(good).rstrip() + ("\n" if line.endswith("\n") else ""))
    return "".join(kept).strip(), removed


def scrub_all(texts: Iterable[str]) -> list[str]:
    return [t for t in (scrub(text)[0] for text in texts) if t]


def find_violations(payload: Any, path: str = "$") -> list[str]:
    """Walk any JSON-like payload and report price advice in strings or price-suggestion keys."""
    problems: list[str] = []
    if isinstance(payload, dict):
        for key, value in payload.items():
            if FORBIDDEN_KEYS.search(str(key)):
                problems.append(f"{path}.{key}: forbidden key")
            problems.extend(find_violations(value, f"{path}.{key}"))
    elif isinstance(payload, list):
        for i, value in enumerate(payload):
            problems.extend(find_violations(value, f"{path}[{i}]"))
    elif isinstance(payload, str) and contains_price_advice(payload):
        problems.append(f"{path}: {payload[:80]}")
    return problems
