# Three-minute demo script

Start both servers first (see the README) and open http://localhost:3000.

| Time | Screen | What to say |
| --- | --- | --- |
| 0:00 | Overview | "Every day a used car sits, it loses value. Managers see which cars are aging, not why. DwellWise predicts how long each car should take, flags the late ones and explains why, without ever touching the price." |
| 0:20 | Overview outlook and insights | "About 30 more cars will turn Aging in two weeks if nothing changes; quick photo and listing fixes cut that to about 11. These insights are written from the data every time the lot loads." |
| 0:40 | Ask box: "Why are Camrys aging?" then "Should I lower the price?" | "Plain questions, answered offline from the data. And it won't give price advice, by design." |
| 1:00 | Click the 2022 Toyota Camry | "The story reads top to bottom: 62 days on the lot, 39 past expected. Listing completeness and price position are the main causes, and 11 days aren't explained by the listing at all." |
| 1:20 | Waterfall and sell-through curve | "The cause days add up exactly; they're Shapley values. This curve is the chance it's still unsold by each day: as listed, with quick fixes, and at best practice." |
| 1:45 | How similar cars sold | "Fast-selling Camrys had complete listings and service history. This one has neither." |
| 2:00 | Select quick fixes, watch What if; open the price evidence | "Tick the fixes and predicted days drop by about 15. Price position is a like-for-like percentile with the 33 comparable cars as evidence, never a suggestion." |
| 2:20 | Fix queue | "Today's plan for the merchandiser: every non-price fix, ranked, with tick-boxes and export." |
| 2:35 | Model | "41% more accurate than the baseline, well calibrated, and on synthetic data we check the explanations too: the top cause matches the true cause 88% of the time." |

## Backup cars

- **2023 Toyota RAV4** (`DWDEMO0000000RAV4`): no photos at all; photos are the cause, and adding 25 photos saves about 11 days.
- **2021 Ford F-150** (`DWDEMO0000000F150`): a perfect listing at Downtown, which sells trucks slowly; store fit is the cause and Valley is the suggested move.
