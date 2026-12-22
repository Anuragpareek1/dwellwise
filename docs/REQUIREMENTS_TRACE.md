# Requirements traceability

| ID | Requirement | Tag | Where it lives | Test |
| --- | --- | --- | --- | --- |
| R1 | Predict expected days to sell | MUST | `ml/train.py`, `ml/predict.py`, `ml/explain.py` | `test_model_beats_baseline_by_25_percent` |
| R2 | Flag cars aging beyond prediction | MUST | `services/anomaly.py` | `test_aging_needs_both_ratio_and_gap` |
| R3 | Explain each car with ranked factors | MUST | `ml/explain.py` | `test_factor_days_add_up_to_the_explained_gap`, `test_crafted_cars_show_the_expected_top_cause` |
| R4 | Listing completeness factor | MUST | `features/listing.py` | `test_complete_listing_scores_100`, `test_missing_items_are_named` |
| R5 | Photo quality factor | MUST | `features/photos.py` | `test_zero_photos_scores_zero`, `test_image_analysis_flags_dark_and_blurry` |
| R6 | Price position, never a price | MUST | `features/price_position.py`, `services/guardrail.py`, `schemas.py` | `test_guardrail_*`, `test_whatif_rejects_price_changes`, `test_no_endpoint_ever_gives_price_advice` |
| R7 | Plain-language explanation | MUST | `services/narrative.py` | `test_every_aging_car_gets_a_named_reason` |
| R8 | Non-price fixes | SHOULD | `services/fixes.py` | `test_explain_has_factors_fixes_and_no_price_advice` |
| R9 | Inventory dashboard with filters | MUST | `frontend/app/inventory` | `test_vehicle_list_filters_and_sorts` |
| R10 | Vehicle page with factor chart and fixes | MUST | `frontend/app/vehicle/[vin]` | Type check and build in CI |
| R11 | Evidence for every number | MUST | `EvidenceDrawer`, `/comparables` | `test_comparables_are_evidence` |
| R12 | Honest accuracy vs baseline | MUST | `ml/train.py`, Model page | `test_prediction_interval_is_calibrated` |
| R13 | Documented synthetic data | MUST | `data/generate.py`, `docs/DATA.md` | `test_generator_is_deterministic` |
| R14 | What-if simulator | SHOULD | `services/whatif.py`, `WhatIfPanel` | `test_whatif_more_photos_lowers_predicted_days` |
| R15 | AI listing rewrite | BONUS | `services/llm.py` | `test_rewrite_works_offline` |
| R16 | Store comparison | BONUS | `frontend/app/stores` | `test_stores_and_fix_queue` |
| R17 | Works offline | MUST | `state.py`, no web fonts, template drafts | Whole suite runs with no network |

## Edge cases from the blueprint

| Case | Behaviour | Test |
| --- | --- | --- |
| 0 photos | Photo score 0, photos named as the cause | `test_zero_photos_scores_zero`, RAV4 showcase |
| Fewer than 5 comparables | Falls back to make and body, then body; count shown | `test_rare_model_falls_back_to_make_and_body` |
| Exactly at the threshold | Watch, not Aging | `test_aging_needs_both_ratio_and_gap` |
| Missing price or mileage | Excluded, warning shown | `test_loader_removes_duplicates_and_bad_rows` |
| Duplicate VINs | Most recent listing kept | `test_duplicate_vin_keeps_most_recent_listing` |
| Unknown VIN | 404 | `test_unknown_vin_returns_404` |
| LLM off or failing | Template draft | `test_rewrite_works_offline` |
| Output tries to include a price | Sentence removed | `test_guardrail_catches_price_advice` |
| What-if tries to change price | 400, "Price is not a lever" | `test_whatif_rejects_price_changes` |
