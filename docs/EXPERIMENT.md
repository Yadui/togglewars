# Demo experiment: checkout button copy

This is the A/B test inside `demo-app`. It exists to show deadflag's **SHIP WINNER** path working on a real Flagsmith Experimentation experiment. **Traffic is simulated** (see below). Everything else is real Flagsmith.

## Hypothesis
Changing the checkout button from **"Buy now"** to clearer copy (**"Complete purchase"**) increases the share of users who complete checkout.

## Flag
- Key: `checkout_button_copy` (multivariate)
- Control: `Buy now`
- Variants: `complete_purchase` = "Complete purchase", `pay_securely` = "Pay securely"
- Code: `demo-app/src/button.ts`, `(await flagsmith.getExperimentFlag('checkout_button_copy', userId)).value`, which also records the exposure

## Metric
- `purchase`, aggregation *occurrence* (did the identity purchase at least once), higher is better
- Fired from `demo-app/src/checkout.ts` with `flagsmith.trackEvent('purchase', { identifier: userId })`

## Traffic
- Environment: Production; 100% of identities enrolled, split about a third each
- Source: `demo-app/scripts/simulate-traffic.ts`, 900 simulated users. Each one is a real Flagsmith identity that Flagsmith enrols and buckets. Each converts with a probability we set: Buy now 8%, Complete purchase 16%, Pay securely 10%. This follows step 8 of Flagsmith's own coding-agent setup prompt ("send test traffic with a short script that simulates a few hundred users").

## Results (Flagsmith, as of 2026-11-28 07:11 UTC)
| Variant | Users | Purchases | Rate | Chance to win | Lift vs control (95% CI) |
|---|---|---|---|---|---|
| control: Buy now | 310 | 24 | 7.7% | | |
| complete_purchase | 262 | 49 | 18.7% | **99.4%** | +142% (+30% to +253%) |
| pay_securely | 324 | 25 | 7.7% | 49.5% | 0% (−54% to +53%) |

No sample ratio mismatch warning.

## What the numbers mean
The engine recovered the effect we planted: "Complete purchase" converts at roughly twice the control rate, and its whole credible interval is above zero. "Pay securely" is indistinguishable from control, because its interval crosses zero. That's expected: we gave it only +2 points over control, and about 300 users per arm is too few to detect that. With real users, this is the point to stop, or to keep running if the decision matters.

## Decision → cleanup
1. A human ends the experiment in Flagsmith and rolls out `complete_purchase`.
2. `deadflag triage` reports **SHIP WINNER** `checkout_button_copy` with these results as evidence.
3. `deadflag clean` hard-codes "Complete purchase", deletes the experiment lookup, typechecks and opens the PR.
4. After merge, `deadflag retire checkout_button_copy` archives the flag.
