# DwellWise

**Every day a used car sits, it loses value. DwellWise tells you why it's sitting.**

DwellWise predicts how many days each used car on a dealer's lot should take to sell, flags the
cars running well past that, and explains why in plain language: weak photos, an incomplete
listing, a price position out of line with similar cars, or a store that sells that kind of car
slowly. It suggests fixes a manager can act on today and shows their predicted effect.
**It never sets or recommends a price.**

> "A tool that explains why a specific used vehicle is aging in inventory beyond its predicted
> days to sell, pointing to factors like listing completeness, photo quality, or price position,
> rather than setting the price itself."
> Theme card: Days to Sell Anomaly Explainer (Tek Qubit Theme 2: Data Analytics, Insights from
> Customer Data)

Built by [Anurag Pareek](https://github.com/Anuragpareek1).

## Results

| | |
| --- | --- |
| Error vs a per-model median baseline | **41% lower** (7.1 vs 12.1 days mean absolute error) |
| 80% prediction range | covers **80.1%** of held-out cars |
| Explanation finds the true cause | **88%** of flagged cars (top two: 99%), checked against the hidden rules of the synthetic data |
| Startup, 4,000 listings | about 2 seconds, then every page is served from memory |
| Tests | 63 backend, 11 frontend; lint, types and build in CI |

All data is synthetic and labelled as such. See [docs/DATA.md](docs/DATA.md).

## What it does

- **Overview**: the lot at a glance. Status counts, an **aging outlook** (how many more cars
  turn Aging in 7, 14 or 30 days, with and without quick fixes), **auto-written insights**
  ("Photo quality drives 46% of the extra days"), the cause mix, a days-on-lot vs expected
  scatter, and the top fixes to do today.
- **Ask about your lot**: plain-English questions ("Why are Camrys aging?", "Which store is
  slowest for trucks?", "What should I fix first?") answered from the data, offline. An
  optional LLM handles questions the rules can't place. Price questions get an honest no.
- **Inventory**: every car with a drawn thumbnail, days on lot against expected, status,
  at-risk probability, main cause and days to win back. Sort, filter, search, export CSV.
- **Vehicle**: a three-step story (what's happening, why, what to do); a timeline from listing
  to the aging line; a waterfall from expected days to days on lot, with an honest
  *unexplained* share; a **sell-through curve** (chance still unsold by day, as listed, with
  fixes and at benchmark); **how similar cars sold** (fast sellers against this listing); a
  fix plan with a live what-if; listing quality gauges and angle coverage; price position as
  a percentile with the comparable cars as evidence; SHAP drivers; a description draft; a
  photo checker.
- **Fix queue**: today's plan, every non-price fix ranked by days saved for the effort, with
  done tick-boxes, filters by cause and effort, and CSV export.
- **Stores**: aging share, at-risk cars and cause mix per store, plus a store by body type
  heatmap.
- **Model**: error against the baseline, a calibration chart, the error distribution, a
  confusion matrix of true vs explained causes, feature importance and training details.
- Light and dark mode, keyboard search (press `/`), works offline, no price advice anywhere.

## How it works

1. **Predict.** A LightGBM model on `log(1 + days to sell)`, trained on listings old enough to
   have sold (so recent slow cars don't bias it), split by listing date.
2. **Benchmark.** *Expected* days = the same car with a best-practice listing, at the market
   middle for price position, at a typical store.
3. **Flag.** Aging = more than 1.5x expected and at least 10 days over. Watch = at least 1.1x.
   At risk = not aging yet but at least an 80% chance of aging as listed.
4. **Explain.** Group Shapley values over four factors, so the days add up exactly to the gap.
   What the listing can't explain is shown as unexplained, not blamed on the listing.
5. **Fix.** Each non-price action is simulated and ranked by days saved.
6. **Prove.** Comparable cars, model metrics and the synthetic-data check are one click away.

Price position is measured *like for like*: inside each set of comparable cars (same model,
year within 2, mileage within 25,000, listed within 90 days), prices are adjusted for mileage
and age before ranking. It is shown as a percentile only.

More detail: [architecture](docs/ARCHITECTURE.md), [model card](docs/MODEL_CARD.md),
[blueprint review and additions](docs/REVIEW.md).

## Run it

You need Python 3.11+ and Node.js 22.

**macOS or Linux**

```bash
make setup      # backend venv + frontend packages
make api        # terminal 1: http://127.0.0.1:8000/docs
make web        # terminal 2: http://localhost:3000
```

**Windows**: see [RUN_ON_WINDOWS.md](RUN_ON_WINDOWS.md).

**Docker**

```bash
docker compose up --build
```

The first start generates the demo data and trains the model; nothing is downloaded at run
time, so the demo works offline. Optional AI description drafts use Groq or a local Ollama
(see `.env.example`); without them a template draft is used.

## Real data (optional)

The demo runs on generated sample data. With the Kaggle
[US Used Cars](https://www.kaggle.com/datasets/ananaymital/us-used-cars-dataset) dump (`archive.zip`,
CarGurus listings from 9 Sep 2020) it can use real cars. The files built from it are included in `data/kaggle` and `data/real`, and `.env` turns the real lot on; the
2.3 GB dump itself is not (GitHub's file limit is 100 MB).

```
cd backend
python scripts/kaggle_convert.py <path>/archive.zip ../data/kaggle   # market data, about 2 min
python scripts/build_real_lot.py <path>/archive.zip                        # real lot, about 2 min
```

Then put the two lines the second script prints (`DATA_PATH`, `AS_OF_DATE`) in `.env` and restart the backend.

- **Lot:** 492 real listings from four Dallas-area dealers, with real price positions among real comparables.
- **Model:** still trained on the sample sold history, because the Kaggle data has no sold cars. The app says so.
- **Photos:** not in the Kaggle data. Real cars count as meeting the photo standard and show "Not in data".

**Check a car from a photo** (`/check`) uses an offline CLIP recognizer in its own environment
(PyTorch is too large for the main one): see `backend/recognizer/server.py`, then start it with
`run_recognizer.cmd`. It knows the US models in the Kaggle data plus common Indian models; it can
confuse lookalikes and says "Not sure" when it is.

## Checks

```bash
make check      # ruff, mypy, pytest, TypeScript, vitest
```

## Project structure

```
dwellwise/
|-- backend/
|   |-- app/
|   |   |-- main.py              FastAPI routes
|   |   |-- config.py            Settings and thresholds
|   |   |-- schemas.py           API models (no price lever, no price suggestion)
|   |   |-- state.py             Startup pipeline, in-memory results
|   |   |-- data/                Synthetic generator, catalog, CSV loader
|   |   |-- features/            Listing, photos, price position, feature table
|   |   |-- ml/                  Training, prediction, explanations
|   |   |-- services/            Anomaly, fixes, narrative, what-if, guardrail, LLM
|   |-- tests/
|-- frontend/
|   |-- app/                     overview, inventory, vehicle/[vin], fixes, stores, model
|   |-- components/              Shell, charts (SVG, no chart library), VehicleStory,
|   |                            AskBox, InsightList, WhatIfPanel, EvidenceDrawer, ...
|   |-- lib/                     API client, types, formatting, what-if logic
|-- data/seed/                   Generated vehicles.csv (not committed)
|-- models/                      Trained model (not committed)
|-- docs/
```

## Tech stack

Python 3.11+, FastAPI, Pydantic, pandas, LightGBM (with built-in TreeSHAP), numpy and Pillow for
photo analysis; Next.js 16, React 19, TypeScript, Tailwind CSS 4; pytest, ruff, mypy, vitest;
Docker Compose and GitHub Actions. No paid services.

## Limits

- Synthetic data. Real dealer data plugs into the same loader; metrics must be re-checked.
- Store fit is an association, not a guarantee that moving a car saves those days.
- Unsold cars are censored; the training rule handles most of the bias, and a survival model is
  the next step.

## Future work

Real data through a dealer system export, a survival model, photo angle and damage detection,
lead and marketplace signals, nightly retraining with drift checks, per-dealer thresholds.
