# Architecture and technical design

## Flow

```
Seed data or dealer CSV
        |
        v
Loader (validate, de-duplicate)  ->  Feature builder  <-  Photo scorer (numpy, Pillow)
                                          |               <-  Like-for-like price position
                                          v
                          Days-to-sell model (LightGBM, log target)
                           |                  |                  |
                           v                  v                  v
                 Anomaly rules +      Explainer: group     Fix simulator
                 calibrated risk      Shapley + TreeSHAP   (non-price levers)
                           \                  |                  /
                            v                 v                 v
                         In-memory state (computed once at startup)
                                          |
                                          v
                        FastAPI  --->  Next.js dashboard
                                          |
                                          +-- optional --> LLM description draft (guardrailed)
```

Startup takes about 2 seconds for 4,000 listings: generate data if missing, build features,
load or train the model (retrained automatically when the data changes), explain every car on
the lot, rank every fix. Requests are then served from memory, so every page loads well inside
the 2-second and 500 ms targets, and nothing needs the network.

## Backend modules

| Module | Job |
| --- | --- |
| `data/generate.py` | Synthetic lot with documented rules and hidden ground truth |
| `data/loader.py` | CSV schema check, type coercion, bad rows, duplicate VINs |
| `features/listing.py` | Completeness score (7 weighted checklist items) |
| `features/photos.py` | Photo score from metadata, and image analysis (brightness, Laplacian blur) |
| `features/price_position.py` | Time-aware comparables, raw and like-for-like percentiles |
| `features/build.py` | Feature table, factor groups, best-practice resets |
| `ml/train.py` | Censoring-aware time split, baseline, metrics, interval calibration |
| `ml/predict.py` | Predictions, exact TreeSHAP, prediction range, exceedance chance |
| `ml/explain.py` | Benchmark, as-listed prediction, group Shapley attribution |
| `services/anomaly.py` | On track, Watch, Aging, and the at-risk rule |
| `services/fixes.py` | Non-price actions and the days each saves |
| `services/narrative.py` | One-paragraph explanation and the price note |
| `services/whatif.py` | Re-predicts after listing changes; no price lever |
| `services/guardrail.py` | Removes price amounts and advice from any generated text |
| `services/llm.py` | Template description draft, optional Groq or Ollama |
| `services/insights.py` | Lot insights worded from templates over the data and model |
| `services/peers.py` | Similar sold cars, fast and slow quartiles, and the comparison story |
| `services/ask.py` | Rule-based question parser and answers; optional LLM fallback |
| `state.py` | Startup pipeline and in-memory results |
| `main.py` | FastAPI routes |

## Explanations in detail

For each car on the lot the model is asked 1 + 8 + 4 x 8 questions in one batch: the car as
listed, and every combination of resetting the four factors to best practice (photos, listing,
price position, store; a store reset is averaged over all four stores).

- **As listed** is the prediction with nothing reset.
- **Expected** is the prediction with all four reset: best-practice photos and listing, price
  position at the market middle (percentile at most 50), typical store.
- Each factor's **days** is its Shapley value over the 16 coalitions: the average change from
  resetting it, over every order of resetting the others. The four add up exactly to
  `as listed - expected`. One-at-a-time resets, as first planned, do not add up.
- **Unexplained** is `days on lot - as listed`: the part of the delay the listing does not explain.
- **SHAP** (LightGBM's exact `pred_contrib`) is shown separately, grouped, as the % effect on
  predicted days compared with an average car. It answers a different question (why this
  prediction differs from the average car), so it is labelled as such.

## The no-price rule, in layers

1. **No lever**: `WhatIfRequest` has no price field, forbids unknown fields, and any key
   containing "price" gets a 400 with "Price is not a lever".
2. **No field**: no response model has a suggested, target or recommended price.
3. **Price resets move position only**: the benchmark caps the percentile; it never changes the
   list price.
4. **Scrubber**: every generated sentence passes `guardrail.scrub`, which drops sentences with a
   money amount or price advice. The optional LLM is also told not to mention price.
5. **Tests**: guardrail unit tests, and an API sweep over every read endpoint for 40 cars.

Comparable cars' listed prices are shown in the evidence drawer as facts behind the position.

## API

| Method | Path | Returns |
| --- | --- | --- |
| GET | `/api/health` | Status and startup time |
| GET | `/api/summary` | Lot counts, days to win back, data warnings |
| GET | `/api/vehicles?status=&store=&at_risk=&q=&sort=` | Cars on the lot |
| GET | `/api/vehicles/{vin}` | Car detail and listing checklist |
| GET | `/api/vehicles/{vin}/explain` | Explanation, factor days, SHAP groups, fixes, price note |
| GET | `/api/vehicles/{vin}/comparables` | Comparable cars (evidence) |
| POST | `/api/vehicles/{vin}/whatif` | Predicted days before and after listing changes |
| POST | `/api/vehicles/{vin}/rewrite` | Description draft (template, or LLM if configured) |
| POST | `/api/photos/score` | Brightness, blur and photo score for uploaded images |
| GET | `/api/stores` | Aging and cause days per store |
| GET | `/api/fixes?store=&limit=` | Lot-wide fix queue |
| GET | `/api/model/metrics` | Model card numbers, calibration, error histogram, fidelity matrix |
| GET | `/api/vehicles/{vin}/curve` | Chance still unsold by day: as listed, with quick fixes, benchmark |
| GET | `/api/vehicles/{vin}/peers` | How similar sold cars did, fast sellers vs slow, against this listing |
| GET | `/api/insights` | Auto-written lot insights (patterns, opportunities, risks) |
| POST | `/api/ask` | Plain-English question about the lot, answered offline from the data |

Interactive docs: `http://localhost:8000/docs`.

## Smart features

- **Aging outlook.** For every car not yet aging whose aging line falls inside the horizon, the
  chance it is still unsold at the line, given it is unsold today, is
  `S(line) / S(today)` from the log-normal prediction. Summed, that is the expected number of
  new aging cars. The same sum with the quick-fix prediction shows what fixing now is worth.
- **Sell-through curve.** `S(day) = 1 - Phi((log(1 + day) - mu) / sigma)` for the as-listed,
  quick-fix and benchmark predictions.
- **Insights.** Each builder computes one statistic (store by body type medians from the last
  year of sales, cause concentration, quick wins, missing fields with the model's predicted
  effect, thin photo sets, the worst model, the outlook) and words it from a template. Every
  sentence passes the guardrail.
- **Similar cars.** Sold cars of the same model and year band from the last year (falls back to
  body type), split into fastest and slowest quarters; their listing profiles are compared
  with this car's. No prices are used or shown.
- **Ask.** Filters (status, store, body type, model, photos) and intents (count or list, why,
  store comparison, what to fix first, averages, a VIN) are parsed with rules and answered
  from templates. Price questions always get the same honest answer. If `LLM_PROVIDER` is set,
  questions the rules can't place go to the model with a short fact sheet, then the guardrail.
