# Rules for AI coding assistants

- **Never add price advice.** DwellWise explains price *position* (a percentile among comparable
  cars) and never proposes a price, a price change, a target, a discount or an amount. Do not add
  a price field to the what-if request or a "suggested price" field to any response. Run
  `pytest tests/test_api.py::test_no_endpoint_ever_gives_price_advice` after touching text.
- **Leakage rule.** `days_on_lot`, `days_to_sell`, `sold` and any `gt_*` column are never model
  features (`backend/app/features/build.py`).
- After changing a listing column in code, call `recompute_derived` so scores and `store_body`
  stay consistent.
- Explanations use group Shapley over four factors; contributions must add up to
  `as_listed_days - expected_days` (there is a test for it).
- Keep the demo offline: no runtime downloads, no web fonts, LLM optional.
- Backend checks: `ruff check . && ruff format --check . && mypy && pytest -q` in `backend/`.
  Frontend checks: `npm run typecheck && npm test && npm run build` in `frontend/`.
- Commit messages: `type(scope): summary`, for example `feat(ml): add shap factor grouping`.
