# Interview preparation

| Question | Short answer |
| --- | --- |
| Why LightGBM? | Tabular data, strong accuracy, trains in under a second here, and it has exact TreeSHAP built in, so no extra dependency for explanations. |
| Why predict log days? | Days to sell are right skewed. The log stops a few very slow cars dominating the loss, and its residuals are close to normal, which gives a usable 80% range. |
| Why a time-based split? | In use we predict future listings from past ones. A random split leaks the future. |
| What about cars that haven't sold? | That's right censoring. Recent slow cars are missing from the sold set, which biases a naive model toward fast sellers. I train only on listings at least 150 days old, where nearly every car has sold, and report how many were left out. A survival model is the next step. |
| What does "expected days" mean? | The prediction for the same car with a best-practice listing, at the market middle for price position, at a typical store. |
| How is each cause measured? | Group Shapley values: reset the four factors to best practice in every possible order and average each factor's effect. They add up exactly to the explained gap. Resetting one at a time does not add up. |
| How is that different from SHAP? | SHAP explains why this car's prediction differs from the average car, feature by feature. The factor days explain the gap to this car's own best-practice version. Both are shown, labelled differently. |
| What is "unexplained"? | Days on lot minus the as-listed prediction. If it's large, the listing isn't the problem: demand or something unrecorded is. The tool says so instead of blaming the listing. |
| How do you know the explanations are right? | On synthetic data I keep the hidden rule that slowed each car. For flagged cars, the top explained cause matches it 88% of the time, and it's in the top two 99% of the time. |
| Why a like-for-like price percentile? | Comparables span 25,000 miles and two model years, so a raw percentile mostly measures mileage (0.43 correlation with the true premium). Ranking residuals of a small age-and-mileage fit inside the comparable set raised it to 0.89. The fitted values are never shown or used as a price. |
| How do you avoid setting prices? | Five layers: no price lever in the what-if schema, no price field in any response, price resets move only the position, a scrubber on all generated text, and a test that sweeps every endpoint. |
| What does "at risk" mean? | Not aging yet, but with at least an 80% chance of still being unsold at the aging line as listed, from the calibrated prediction spread. |
| Why synthetic data? | No public dataset has days on lot with photo quality and listing completeness. The rules are documented, the data is labelled, and the loader takes a real CSV with the same columns. |
| How would this fit a dealer platform? | It reads the inventory and listing data a dealer management system already holds, runs nightly, and pushes the fix queue to merchandisers. Price stays with the pricing tool. |
| What would you do next? | Real data, a survival model, photo angle detection, lead and marketplace signals, nightly retraining with drift checks, and per-dealer thresholds. |
