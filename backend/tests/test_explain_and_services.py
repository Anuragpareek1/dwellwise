from __future__ import annotations

import numpy as np
import pytest

from app.config import get_settings
from app.features.build import FACTORS
from app.services.anomaly import Status, classify
from app.services.guardrail import contains_price_advice, find_violations, scrub
from app.services.llm import template_draft
from app.services.narrative import explanation, price_note
from app.state import AppState


def test_factor_days_add_up_to_the_explained_gap(state: AppState) -> None:
    lot = state.lot
    total = sum(lot[f"contrib_{f}"] for f in FACTORS)
    np.testing.assert_allclose(total, lot["as_listed_days"] - lot["expected_days"], atol=1e-6)


def test_gap_splits_into_explained_and_unexplained(state: AppState) -> None:
    lot = state.lot
    explained = lot["as_listed_days"] - lot["expected_days"]
    np.testing.assert_allclose(explained + lot["unexplained_days"], lot["gap_days"], atol=1e-6)


@pytest.mark.parametrize(
    ("vin", "cause"),
    [
        ("DWDEMO0000000RAV4", "photos"),
        ("DWDEMO0000000F150", "store"),
        ("DWDEMO0000000CAMR", "listing"),
    ],
)
def test_crafted_cars_show_the_expected_top_cause(state: AppState, vin: str, cause: str) -> None:
    car = state.car(vin)
    assert car["status"] == Status.AGING
    assert car["top_cause"] == cause


def test_overpriced_demo_car_names_price_position(state: AppState) -> None:
    text = explanation(state.car("DWDEMO0000000CAMR"))
    assert "price position" in text and "similar cars" in text


def test_explanation_fidelity_on_synthetic_truth(state: AppState) -> None:
    fid = state.model.metrics["fidelity"]
    assert fid["available"] and fid["top1_agreement"] >= 0.6 and fid["top2_agreement"] >= 0.8


def test_every_aging_car_gets_a_named_reason(state: AppState) -> None:
    aging = state.lot.loc[state.lot["status"] == Status.AGING]
    assert len(aging) > 0
    for car in aging.to_dict("records"):
        text = explanation(car)
        assert "main cause" in text or "not explained" in text, text


def test_aging_needs_both_ratio_and_gap() -> None:
    settings = get_settings()
    assert classify(15, 10, settings) == Status.WATCH  # 1.5x but only 5 days over
    assert classify(31, 20, settings) == Status.AGING
    assert classify(30, 20, settings) == Status.WATCH  # exactly at the threshold
    assert classify(21, 20, settings) == Status.ON_TRACK


@pytest.mark.parametrize(
    "text",
    [
        "Reduce the price to move it.",
        "Lower the list price by 5%.",
        "List it at 24,500.",
        "A $1,500 cut would help.",
        "Consider a markdown.",
        "The target price is 22k.",
        "It should be priced lower.",
        "Try repricing this week.",
        "Price it at 21000.",
        "Rs 2 lakh less would sell it.",
    ],
)
def test_guardrail_catches_price_advice(text: str) -> None:
    assert contains_price_advice(text)
    assert scrub(f"Add 5 photos. {text} Add service history.")[0] == (
        "Add 5 photos. Add service history."
    )


@pytest.mark.parametrize(
    "text",
    [
        "Price position: priced above 86% of 29 similar cars after allowing for mileage and age.",
        "Add 7 photos to reach 25.",
        "This car has 34,500 miles.",
        "Consider transferring to Valley (S4), where similar cars sell faster.",
    ],
)
def test_guardrail_leaves_position_and_fixes_alone(text: str) -> None:
    assert not contains_price_advice(text)


def test_no_generated_text_contains_price_advice(state: AppState) -> None:
    for car in state.lot.to_dict("records"):
        for text in (explanation(car), price_note(car), template_draft(car)):
            assert not contains_price_advice(text), text
    assert not find_violations(state.actions["title"].tolist())


def test_find_violations_spots_forbidden_keys() -> None:
    assert find_violations({"suggested_price": 1})
    assert not find_violations({"list_price": 1, "price_percentile": 50})


def test_at_risk_is_only_for_cars_not_yet_aging(state: AppState) -> None:
    risky = state.lot.loc[state.lot["at_risk"]]
    assert len(risky) > 0
    assert (risky["status"] != Status.AGING).all()
    assert (risky["aging_risk_pct"] >= 80).all()
    assert len(risky) < 0.5 * (state.lot["status"] != Status.AGING).sum()
    text = explanation(risky.iloc[0].to_dict())
    assert "at risk of aging" in text


def test_benchmark_uses_a_typical_store_not_the_best_one(state: AppState) -> None:
    store = state.lot["contrib_store"]
    assert (store > 0.5).any() and (store < -0.5).any()
