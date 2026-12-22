# Product requirements

## Problem

Used cars lose value every day they sit. Managers can see which cars are aging but not why, so
they default to cutting price, which loses margin even when the real problem was the listing.

## Users

| User | Goal | What DwellWise gives them |
| --- | --- | --- |
| Used-car manager | Turn aging stock without blind price cuts | Ranked aging list, causes in days, fixes |
| Merchandiser | Fix listings quickly | Fix queue with exact photos, angles and fields; photo checker; description draft |
| Dealer group GM | Compare stores | Aging, at-risk and cause days per store |

## Goals

- Predict expected days to sell with an honestly reported error.
- Flag aging cars, explain each with factors that add up, and say what is unexplained.
- Warn early about cars likely to age, with a probability.
- Recommend non-price fixes and show their predicted effect.
- Show the evidence behind every number.

## Non-goals

- Setting, recommending or simulating a price.
- Live dealer-system integration (CSV import instead), authentication, multiple tenants.

## User stories

| ID | Story | Acceptance | Status |
| --- | --- | --- | --- |
| U1 | See all cars ranked by how far past expectation they are | Sortable table: on lot, expected, gap, status | Done |
| U2 | Open an aging car and see why | Factor days that add up, one-paragraph explanation | Done |
| U3 | See listing gaps | Missing fields and photo angles listed | Done |
| U4 | See price position without a price suggestion | Percentile and count; no price advice | Done |
| U5 | See the evidence behind a number | Comparable cars open on click | Done |
| U6 | Get suggested fixes | Checklist grouped by cause, with days saved | Done |
| U7 | Try a what-if | Predicted days update after changes | Done |
| U8 | Compare stores | Aging, average gap, top cause per store | Done |
| U9 | Know what to fix first across the lot | Fix queue ranked by days saved and effort | Added |
| U10 | Catch a car before it ages | At-risk flag with its probability | Added |
| U11 | Check new photos before they go live | Upload photos, get a score and tips | Added |

## Success metrics

| Metric | Target | Result |
| --- | --- | --- |
| Model error vs baseline | At least 25% lower | 41% lower |
| Aging cars with a named reason | 100% | 100% (a factor, or the unexplained share) |
| Explanation finds the true cause | Not in the blueprint | 88% top cause, 99% top two |
| One explanation | Under 500 ms | Served from memory |

## Non-functional

Zero paid services; offline demo; WCAG AA contrast with status shown as text; synthetic data
labelled on every page.
