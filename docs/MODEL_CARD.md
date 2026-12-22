# Model card: DwellWise days-to-sell model

| Item | Value |
| --- | --- |
| Task | Predict days to sell for a used-car listing |
| Algorithm | LightGBM gradient-boosted trees, 400 rounds, learning rate 0.03, 15 leaves, seed 42 |
| Target | `log(1 + days_to_sell)`, converted back after predicting |
| Training data | Sold listings that are at least 150 days old (censoring fix); 2,534 train, 634 test |
| Split | By listing date: oldest 80% train, newest 20% test |
| Baseline | Median days to sell for the same vehicle model, from the training split |
| Features | 16 numeric and 4 categorical (see `features/build.py`); no outcome columns |

## Results on the held-out test listings

| Metric | DwellWise | Baseline |
| --- | --- | --- |
| Mean absolute error | 7.1 days | 12.1 days |
| Median absolute error | 5.3 days | 10.0 days |
| Improvement in mean error | **41.4%** | |
| R-squared on log days | 0.72 | |
| 80% prediction range coverage | 80.1% (target 80%) | |
| Explanation fidelity, top cause | 88% of 76 flagged cars | |
| Explanation fidelity, top two | 99% | |

Error by body type: sedan 6.6, SUV 7.1, wagon 7.6, truck 7.8 days.

These numbers are recomputed every time the model is trained, and the Model page shows the
live values. Four parameter settings were compared once; the first was kept, so the test set
was not used for tuning beyond that.

## How the uncertainty is measured

Residuals on the log scale are close to normal (the generator uses lognormal noise, and real
days-to-sell data is right skewed in the same way). Their spread on the test set, 0.20, gives:

- an **80% range** for each car (shown on the vehicle page), and
- the **exceedance chance**: how many cars like this, listed this way, are still unsold after
  this many days. That is the "Still unsold this long" column and the at-risk probability.

## Intended use and limits

- Intended to explain aging inventory and rank non-price fixes. Not intended to set prices.
- Trained on synthetic data. On real data, retrain and re-check the metrics before relying on it.
- Days to sell for unsold cars are censored. The matured-listing rule handles this for training;
  a survival model is future work.
- Store fit is an association in the data, not a promise that moving a car will save those days.
