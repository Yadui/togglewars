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
- Source: `demo-app/scripts/simulate-traffic.ts`, simulated users. Each one is a real Flagsmith identity that Flagsmith enrols and buckets. Each converts with a probability we set: Buy now 8%, Complete purchase 16%, Pay securely 10%. This follows step 8 of Flagsmith's own coding-agent setup prompt ("send test traffic with a short script that simulates a few hundred users").
- Simulated traffic means the numbers change on every run. Flagsmith's results page and `deadflag triage` always show the live figures.

## Results (Flagsmith, experiment 1559, 1,758 users, 2026-11-28)
| Variant | Users | Purchases | Rate | Chance to beat control |
|---|---|---|---|---|
| control: Buy now | 596 | 47 | 7.9% | |
| complete_purchase | 603 | 84 | 13.9% | **99.4%** |
| pay_securely | 559 | 70 | 12.5% | 98.1% |

An earlier run with 896 users gave complete_purchase 99.4% (+142% lift) and pay_securely 49.5%. That run was ended, and `npm run reset-demo` replaced it with this experiment.

## What the numbers mean
Both new copies beat "Buy now". "Complete purchase" is the strongest, which matches the effect we planted (16% vs 8%). "Pay securely" also clears 95% this time, but it had only about 50% in the smaller first run. A real +2 point effect needs well over 300 users per arm to show up reliably, so with real users you would keep running before trusting it. The lesson the demo teaches matches the one Flagsmith teaches: sample size decides how much you can trust "chance to win".

## In Flagsmith

The results page: Flagsmith's Bayesian engine calls complete_purchase the winner with 99% probability.

![Experiment results in Flagsmith](img/flagsmith-experiment-results.webp)

The analysis: both new copies beat control, but pay_securely's 95% interval starts at +3%, almost zero, while complete_purchase's starts at +16.8%.

![Per-variant analysis with credible intervals](img/flagsmith-experiment-analysis.webp)

The human decision: *Complete experiment → Roll out a variant → complete_purchase*. deadflag reads exactly this choice.

![The Complete experiment dialog](img/flagsmith-complete-experiment.webp)

## Decision → cleanup
1. A human ends the experiment in Flagsmith and rolls out `complete_purchase`.
2. `deadflag triage` reports **SHIP WINNER** `checkout_button_copy` with these results as evidence.
3. `deadflag clean` hard-codes "Complete purchase", deletes the experiment lookup, typechecks and opens the PR.
4. After merge, `deadflag retire checkout_button_copy` archives the flag.
