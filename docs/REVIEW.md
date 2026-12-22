# Blueprint review and additions

This note reviews the DwellWise blueprint (v1.0, December 2026) before building it, lists the gaps
and risks found, and records which additions were chosen and why. The theme card stays the
scope: explain why a used vehicle is aging past its predicted days to sell, using listing
completeness, photo quality and price position, **without ever setting or recommending a price**.

## What the blueprint gets right

- A clear, demo-able flow: inventory list, vehicle "why" page, fixes, what-if, evidence, stores, model card.
- Requirements R1 to R17 map one-to-one to files, so progress is easy to trace.
- A time-based split, a per-model median baseline and a stated MAE target keep the model honest.
- The no-price rule is a product decision, not an afterthought, with edge cases written down.

## Gaps and risks

| # | Gap or risk | Why it matters | Fix chosen |
| --- | --- | --- | --- |
| G1 | One-factor-at-a-time resets do not add up. Resetting photos, then listing, then price separately double counts shared effects, so the bars do not sum to the gap. | A manager sees "photos 20 days + listing 15 days + price 18 days" on a 39-day gap and stops trusting the numbers. | **Group Shapley counterfactuals**: average each factor's effect over all 16 orders of resetting the four factors. Contributions add up exactly to the explained gap. |
| G2 | "Expected days" is the best-practice benchmark, so every imperfect listing looks late. The blueprint has no way to say "the listing is fine, the market is slow". | Blaming the listing for market softness sends merchandisers on pointless work. | Show **two predictions**: benchmark (best-practice listing, market position) and as-listed. Gap = explained by the four factors + **unexplained** remainder (market or unrecorded causes), stated honestly. |
| G3 | Training only on sold cars biases the model toward fast sellers: the slowest recent cars have not sold yet (right censoring). | Predictions come out too optimistic and too many cars get flagged. | Train only on **matured listings** (listed at least 150 days before the as-of date, where nearly every car has sold). The model card reports how many listings were excluded and why. |
| G4 | Comparables ignore time. A car listed in March is compared with cars listed in November. | Market prices drift; the percentile is distorted and leaks future information. | **Time-aware comparables**: only cars listed within 90 days of the subject. |
| G5 | The synthetic generator uses `photo_score` and `completeness_score` directly, so the model "recovering the rules" is circular. | An interviewer will spot that the target is a function of the model's own features. | Ground truth uses **raw attributes** (photo count with diminishing returns, a missing interior shot, a hidden fair value for price) in shapes different from the scores. Hidden ground-truth effects are kept so we can measure **explanation fidelity**. |
| G6 | Status is a hard threshold with no sense of how unusual a car is. | "Aging" at 1.5x for a high-variance model means less than for a steady seller. | **Calibrated exceedance probability**: "about 4% of cars like this, listed this way, take this long". Log-scale residuals give an 80% prediction interval whose coverage is tested. |
| G7 | No early warning. A car is only flagged once it has already aged. | Fixing a listing on day 5 is worth more than on day 50. | **At risk** flag: on-track cars whose as-listed prediction already crosses the aging line. |
| G8 | Fixes are per car only. A merchandiser works across the lot. | The real daily question is "what should I fix first today?" | **Fix queue**: every non-price action across the lot, ranked by predicted days saved and effort. |
| G9 | Photo quality is only synthetic metadata; the OpenCV path is never exercised. | "Computer vision" in the pitch should be real code that runs. | **Photo checker endpoint**: upload photos, get brightness, blur (variance of the Laplacian) and a set score. Pure numpy and Pillow, so no OpenCV install is needed. |
| G10 | The guardrail is described as a filter on text only. | Filters miss things; a design that cannot express a price is stronger. | **Guardrail by design and by test**: price is not a field in the what-if schema (requests that try get a 400), narrative and LLM text is scrubbed, and a test sweeps every API response for price advice. |
| G11 | The `shap` package pulls in numba and llvmlite, a heavy install for one feature. | Slower setup, more to break in CI. | Use LightGBM's **built-in exact TreeSHAP** (`pred_contrib=True`). Same values, no extra dependency. |
| G12 | The feature list omits the vehicle model itself, while the baseline is the per-model median. | Without the model identity the regressor has to rediscover it from proxies and may not beat the baseline. | Add `make_model` as a categorical feature. |
| G13 | Google Fonts via the network breaks the offline demo (R17). | The demo fails on a plane or in a room with bad Wi-Fi. | Use a system font stack with Inter first; nothing is fetched at build or run time. |

## Additions chosen

1. Group Shapley factor attribution that sums exactly to the explained gap (G1).
2. Benchmark vs as-listed predictions and an honest "unexplained" share (G2).
3. Censoring-aware training on matured listings (G3) and time-aware comparables (G4).
4. Non-circular synthetic data with hidden ground truth and a measured explanation fidelity score (G5).
5. Exceedance probability and an 80% prediction interval with tested coverage (G6).
6. "At risk" early warning for cars not yet aging (G7).
7. Lot-wide Fix queue page ranked by days saved and effort (G8).
8. Real photo checker endpoint and UI (G9).
9. Price guardrail enforced by schema, scrubber and an API-wide sweep test (G10).
10. Built-in TreeSHAP and the `make_model` feature (G11, G12).
11. Offline listing rewrite: a deterministic template draft when no LLM is configured, with the LLM optional on top (R15).
12. A fuller Model page: MAE vs baseline, interval coverage, fidelity, error by body type.

## Considered and left out

- **Holding cost in currency per day.** Useful to dealers, but it puts money figures next to
  price position and blurs the no-price line. Days recoverable is used as the priority signal instead.
- **Full survival model** (Cox or accelerated failure time). The matured-listing fix handles most of
  the bias for this data; a survival model stays in future scope.
- **Angle detection with a vision model.** Angles stay as listing metadata; CLIP-style detection
  needs model downloads and breaks offline use.

## The no-price rule, stated once

DwellWise shows where a car's list price sits among comparable cars (a percentile and the number
of comparables) and shows the comparable cars as evidence. It never proposes a price, a price
change, a target, a discount or an amount to cut. Price is not a lever in the what-if simulator.

## Gaps found while building

These came up once real numbers were on the screen. Each one is fixed in the code.

| # | Gap found | What it caused | Fix |
| --- | --- | --- | --- |
| G14 | The raw price percentile mostly measured **mileage**. Comparables span 25,000 miles and two model years, so a low-mileage car always looked "overpriced". It correlated only 0.43 with the true price premium in the data. | Price position was rarely named as a cause, even for cars priced well above the market. | **Like-for-like price position**: inside each comparable set, a small least-squares fit of log price on age and mileage; the car's percentile is taken on the residuals. Correlation with the true premium rose to 0.89. The raw percentile is still shown as evidence. No fitted value is ever shown or used as a price. |
| G15 | The model learned store effects poorly: a truck at the slowest truck store was predicted only about 17% slower than at the fastest, while the data showed about 55%. | Store fit was under-reported. | Added a `store_body` feature (store crossed with body type), which is what "store fit" really means. Error vs baseline improved from 37% to 41%. |
| G16 | The benchmark used the **fastest** store. A car cannot be in every store at once, so the benchmark was too optimistic: the median car was predicted to take 1.95x its "expected" days. | Too many cars looked late, and store fit could only ever add days. | The benchmark now averages over a **typical store**. Store fit is signed: a slow store for this kind of car adds days, a good one takes them away. The fastest store is still offered as a fix. |
| G17 | A simple "predicted to cross the aging line" rule flagged most of the lot as at risk. | A warning that fires on most cars is ignored. | **At risk** now means: not yet aging, and at least an 80% chance (from the calibrated spread) of still being unsold at the aging line as listed. About a quarter of non-aging cars qualify, and each shows its chance. |
| G18 | "Days recoverable" counted moving the car to the fastest store. | Overstated what a manager can win back this week. | Days to win back now counts only photo and listing fixes at the car's current store. Transfers are listed as a separate, bigger move. |
| G19 | The store-reset code changed `store_id` without recomputing the store-body feature. | Store fit showed 0 days for a truck at the worst truck store. | All changes go through `recompute_derived`, and a test checks store fit can be both positive and negative. |

## Second round: design and smarter features

Feedback after the first local run: the screens were plain tables and text, rows were cluttered
with VINs, wide tables overflowed on a 1366px laptop, and the app needed to feel smarter.

| Change | Why |
| --- | --- |
| Sidebar app shell, light and dark themes, keyboard search | A real product layout with clear hierarchy |
| Overview page with charts (status by store, cause donut, days vs expected scatter) | Visual first, tables second |
| Drawn car thumbnails per body type; VIN moved to hover | Rows are scannable; no clutter |
| Tables rebuilt to fit 1366px with responsive columns; fix queue as a list | No horizontal scrolling |
| Vehicle page as a story: what, why, what to do; timeline; waterfall; sell-through curve | The page reads top to bottom like an explanation |
| Aging outlook (7, 14, 30 days, with and without fixes) | Turns the model into a forward-looking plan |
| Auto-written insights | Patterns a manager would otherwise have to dig for |
| Similar-car story | Grounds each recommendation in how comparable cars actually sold |
| Ask about your lot | Natural questions, answered offline; price questions refused honestly |
| Fix queue with done tracking and CSV export; inventory CSV export | Daily workflow, not just analysis |
| Model page with calibration, error histogram and a confusion matrix of causes | Shows the model and the explanations are trustworthy |
| Saved models carry a version, so a code update retrains automatically | Old saved metrics can't break the new Model page |

Charts are hand-written SVG, so no new npm packages were added.
