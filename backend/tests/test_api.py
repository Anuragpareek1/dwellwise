from __future__ import annotations

import io
import itertools
from typing import Any

import numpy as np
from fastapi.testclient import TestClient
from PIL import Image

from app.services.guardrail import find_violations
from app.state import AppState

DEMO = "DWDEMO0000000RAV4"


def test_health(client: TestClient) -> None:
    body = client.get("/api/health").json()
    assert body["status"] == "ok" and body["on_lot"] > 100


def test_unknown_vin_returns_404(client: TestClient) -> None:
    for path in ("", "/explain", "/comparables"):
        assert client.get(f"/api/vehicles/NOPE{path}").status_code == 404
    assert client.post("/api/vehicles/NOPE/whatif", json={}).status_code == 404


def test_vehicle_list_filters_and_sorts(client: TestClient) -> None:
    body = client.get("/api/vehicles", params={"status": "aging"}).json()
    gaps = [v["gap_days"] for v in body["vehicles"]]
    assert body["total"] == len(gaps) > 0
    assert all(v["status"] == "aging" for v in body["vehicles"])
    assert gaps == sorted(gaps, reverse=True)
    store = client.get("/api/vehicles", params={"store": "S4"}).json()
    assert all(v["store_id"] == "S4" for v in store["vehicles"])
    assert client.get("/api/vehicles", params={"q": "rav4"}).json()["total"] > 0


def test_explain_has_factors_fixes_and_no_price_advice(client: TestClient) -> None:
    body = client.get(f"/api/vehicles/{DEMO}/explain").json()
    assert body["factors"][0]["factor"] == "photos"
    assert any(f["key"] == "add_photos" for f in body["fixes"])
    assert "DwellWise does not suggest prices" in body["price_note"]
    assert not find_violations(body)


def test_comparables_are_evidence(client: TestClient) -> None:
    detail = client.get("/api/vehicles/DWDEMO0000000CAMR").json()
    comps = client.get("/api/vehicles/DWDEMO0000000CAMR/comparables").json()
    assert comps["count"] == detail["comps_count"] == len(comps["comparables"])
    assert DEMO not in {c["vin"] for c in comps["comparables"]}


def test_whatif_more_photos_lowers_predicted_days(client: TestClient) -> None:
    resp = client.post(
        f"/api/vehicles/{DEMO}/whatif",
        json={"add_photos": 28, "add_angles": ["front", "rear", "side", "interior"]},
    )
    body = resp.json()
    assert resp.status_code == 200
    assert body["after_days"] < body["before_days"]
    assert body["after_photo_score"] > body["before_photo_score"]


def test_whatif_rejects_price_changes(client: TestClient) -> None:
    for payload in ({"list_price": 20000}, {"price_change_pct": -5}, {"new_price": 1}):
        resp = client.post(f"/api/vehicles/{DEMO}/whatif", json=payload)
        assert resp.status_code == 400
        assert "Price is not a lever" in resp.json()["detail"]


def test_whatif_rejects_unknown_fields_and_stores(client: TestClient) -> None:
    assert client.post(f"/api/vehicles/{DEMO}/whatif", json={"colour": "red"}).status_code == 422
    assert client.post(f"/api/vehicles/{DEMO}/whatif", json={"store_id": "S9"}).status_code == 422


def test_rewrite_works_offline(client: TestClient) -> None:
    body = client.post(f"/api/vehicles/{DEMO}/rewrite").json()
    assert body["source"] == "template" and not body["llm_enabled"]
    assert "Toyota RAV4" in body["draft"]


def test_stores_and_fix_queue(client: TestClient) -> None:
    stores = client.get("/api/stores").json()
    assert {s["store_id"] for s in stores} == {"S1", "S2", "S3", "S4"}
    queue = client.get("/api/fixes", params={"limit": 50}).json()
    priorities = [i["priority"] for i in queue["items"]]
    assert priorities == sorted(priorities, reverse=True)
    assert queue["total_days_recoverable"] > 0


def test_model_metrics(client: TestClient) -> None:
    m = client.get("/api/model/metrics").json()
    assert m["improvement_pct"] >= 25 and m["synthetic_data"] is True


def _png(value: int) -> bytes:
    rng = np.random.default_rng(value)
    arr = rng.integers(max(0, value - 60), min(255, value + 60), (80, 100), dtype=np.uint8)
    buf = io.BytesIO()
    Image.fromarray(arr).save(buf, format="PNG")
    return buf.getvalue()


def test_photo_checker_scores_uploads(client: TestClient) -> None:
    files = [("files", (f"p{i}.png", _png(v), "image/png")) for i, v in enumerate([180, 20])]
    body = client.post("/api/photos/score", files=files).json()
    assert body["count"] == 2
    assert [p["is_dark"] for p in body["photos"]] == [False, True]
    assert any("dark" in tip for tip in body["tips"])
    bad = client.post("/api/photos/score", files=[("files", ("x.png", b"nope", "image/png"))])
    assert bad.status_code == 422


def test_no_endpoint_ever_gives_price_advice(client: TestClient) -> None:
    """Sweep every read endpoint, for a sample of cars, for price advice or price fields."""
    vehicles = client.get("/api/vehicles").json()["vehicles"]
    payloads: list[Any] = [
        client.get(p).json()
        for p in (
            "/api/summary",
            "/api/stores",
            "/api/fixes?limit=500",
            "/api/model/metrics",
            "/api/impact",
            "/api/dataset",
            "/api/outlook",
        )
    ]
    for v in vehicles[:40]:
        for suffix in ("", "/explain"):
            payloads.append(client.get(f"/api/vehicles/{v['vin']}{suffix}").json())
        payloads.append(client.post(f"/api/vehicles/{v['vin']}/rewrite").json())
    assert find_violations(payloads) == []


def test_sell_curve_falls_and_fixes_help(client: TestClient) -> None:
    body = client.get("/api/vehicles/DWDEMO0000000CAMR/curve").json()
    pts = body["points"]
    assert pts[0]["as_listed"] > 0.99 and pts[-1]["as_listed"] < pts[0]["as_listed"]
    assert all(a["as_listed"] >= b["as_listed"] for a, b in itertools.pairwise(pts))
    assert all(p["with_fixes"] <= p["as_listed"] + 1e-9 for p in pts)
    assert body["fixed_days"] < body["as_listed_days"]


def test_summary_outlook_and_cause_mix(client: TestClient) -> None:
    body = client.get("/api/summary").json()
    for row in body["outlook"]:
        assert 0 <= row["expected_new_aging_with_fixes"] <= row["expected_new_aging"]
    assert {c["factor"] for c in body["cause_mix"]} >= {"photos", "listing", "price", "store"}


def test_model_card_has_calibration_and_confusion(client: TestClient) -> None:
    m = client.get("/api/model/metrics").json()
    assert len(m["calibration"]) == 8
    for row in m["calibration"]:
        assert abs(row["predicted"] - row["actual"]) < 0.15 * row["actual"]
    assert sum(map(sum, m["fidelity"]["confusion"])) == m["fidelity"]["cars"]


def test_insights_are_written_and_price_free(client: TestClient) -> None:
    items = client.get("/api/insights").json()
    assert len(items) >= 4
    assert {i["kind"] for i in items} <= {"pattern", "opportunity", "risk"}
    assert find_violations(items) == []


def test_peer_story_compares_with_fast_sellers(client: TestClient) -> None:
    body = client.get("/api/vehicles/DWDEMO0000000CAMR/peers").json()
    assert body["available"] and body["count"] >= 12
    assert body["fast"]["days"] < body["slow"]["days"]
    assert any("service history" in line for line in body["story"])
    assert find_violations(body) == []


def test_ask_answers_common_questions(client: TestClient) -> None:
    def ask(q: str) -> dict[str, Any]:
        resp = client.post("/api/ask", json={"question": q})
        assert resp.status_code == 200
        return resp.json()

    assert ask("What should I fix first today?")["intent"] == "plan"
    lakeside = ask("How many SUVs are aging at Lakeside?")
    assert lakeside["intent"] == "list"
    assert all(c["status"] == "aging" for c in lakeside["cars"])
    assert ask("Why are Camrys aging?")["intent"] == "why"
    assert "Valley" in ask("Which store is slowest for trucks?")["answer"]
    assert ask("hello there")["intent"] == "help"


def test_ask_never_gives_price_advice(client: TestClient) -> None:
    for q in (
        "Should I lower the price on the Camry?",
        "What discount moves trucks?",
        "price the F-150 at 30000",
    ):
        body = client.post("/api/ask", json={"question": q}).json()
        assert body["intent"] == "price"
        assert "doesn't suggest prices" in body["answer"]
        # The question is echoed back as typed; everything DwellWise wrote must be clean.
        assert find_violations({k: v for k, v in body.items() if k != "question"}) == []


def test_impact_compares_matched_groups(client: TestClient) -> None:
    body = client.get("/api/impact").json()
    overall = body["overall"]
    assert overall["met_count"] + overall["not_met_count"] == body["sold_cars"]
    assert overall["matched_groups"] > 0
    # On the synthetic data, better listings sell faster within the same model and store.
    assert overall["matched_days_faster"] > 0
    assert body["synthetic"] is True
    assert "price" not in body["standard"]


def test_import_validates_and_rejects_bad_files(client: TestClient) -> None:
    bad = client.post("/api/import", files={"file": ("x.csv", b"vin,store_id\n1,S1\n", "text/csv")})
    assert bad.status_code == 200
    body = bad.json()
    assert body["ok"] is False and "Missing columns" in body["errors"][0]
    template = client.get("/api/import/template")
    assert template.status_code == 200 and template.text.startswith("vin,store_id")


def test_import_dry_run_then_apply_and_reset(client: TestClient, state: AppState) -> None:
    raw = state.settings.data_path.read_bytes()
    dry = client.post("/api/import?dry_run=true", files={"file": ("lot.csv", raw, "text/csv")})
    assert dry.json()["ok"] is True and dry.json()["applied"] is False
    applied = client.post("/api/import", files={"file": ("lot.csv", raw, "text/csv")}).json()
    assert applied["applied"] is True and applied["dataset"]["source"] == "upload"
    assert client.get("/api/summary").json()["on_lot"] == applied["rows"]["on_lot"]
    assert client.post("/api/import/reset").json()["source"] == "sample"


def test_outlook_curve_rises_and_fixes_help(client: TestClient) -> None:
    body = client.get("/api/outlook?days=30").json()
    pts = body["points"]
    assert len(pts) == 31 and pts[0]["as_listed"] == body["aging_now"]
    assert all(a["as_listed"] <= b["as_listed"] + 1e-9 for a, b in itertools.pairwise(pts))
    assert all(p["with_fixes"] <= p["as_listed"] + 1e-9 for p in pts)


def test_market_endpoint_is_price_free_or_unavailable(client: TestClient) -> None:
    r = client.get("/api/market", params={"make_model": "Honda CR-V", "year": 2018, "price": 21000})
    assert r.status_code in (200, 503)
    if r.status_code == 200:
        body = r.json()
        assert body["comparables"] > 0 and 0 <= body["price_position_pct"] <= 100
        assert find_violations([body]) == []
