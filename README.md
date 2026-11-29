# deadflag

[![CI](https://github.com/Yadui/togglewars/actions/workflows/ci.yml/badge.svg)](https://github.com/Yadui/togglewars/actions/workflows/ci.yml)

**Flagsmith tells you which flags are dead. deadflag removes them.**

**[▶ 2½-min demo video](https://youtu.be/0ZUiQ5nkkUk)** · **[A PR it opened: ship the experiment winner](https://github.com/Yadui/togglewars/pull/6)** · **[An AI-assisted PR it opened](https://github.com/Yadui/togglewars/pull/8)** · **[Try it in 30 seconds](#try-it-in-30-seconds-no-account-needed)**

> TGGLEWARS: Flagsmith Experimentation Hackathon · **Track 02: AI Agents & Feature Flags** · team Dead Flag Society

Feature flags are meant to be temporary, but most of them never get deleted. Flagsmith can tag stale flags (on the Scale-Up and Enterprise plans) and show where they're used (Code References). The cleanup is still manual: open each flag, find the call sites, delete the right branch, open a PR, and remember to delete the flag after merge. Almost nobody does all of that, so flags pile up as dead code.

Experiments end the same way. Flagsmith's docs say it themselves: after you end an experiment and roll out the winner, *"Once it's permanent, clean up the flag and remove the losing variations."* That step is manual too, and it's the one deadflag automates.

```
deadflag triage   →  every flag in your Flagsmith project, sorted into a bucket with evidence
deadflag clean    →  per flag: show the diff → you approve → typecheck → branch + PR
deadflag retire   →  after merge: confirm zero references → you approve → archive in Flagsmith
```

![Every verdict deadflag gives on the demo project](docs/img/triage.png)
<sub>Every verdict from the offline demo, rendered from `deadflag triage --demo examples/demo-flags.json --repo demo-app --json`.</sub>

```mermaid
flowchart LR
    F[(Flagsmith<br/>flags · tags · overrides<br/>experiments · results)] --> T
    C[(Your code<br/>every SDK call)] --> T
    T["<b>triage</b><br/>a verdict + evidence<br/>for every flag"] --> D{"human ends the<br/>experiment in Flagsmith"}
    D --> P["<b>clean</b> 🙋<br/>diff → yes → typecheck<br/>→ branch → PR"]
    T --> P
    P --> M(["you merge"]) --> R["<b>retire</b> 🙋<br/>no references left?<br/>→ yes → archive"]
    P -. "codemod can't prove it safe" .-> A["<b>--ai</b> proposes<br/>deadflag re-checks"] -.-> P
```

## Try it in 30 seconds (no account needed)

`--demo` runs on [`examples/demo-flags.json`](examples/demo-flags.json), a snapshot of the real Flagsmith project from the video, so you need no Flagsmith account or keys. Node 22+.

```bash
git clone https://github.com/Yadui/togglewars && cd togglewars
npm install && (cd demo-app && npm install)
./bin/deadflag.js triage --demo examples/demo-flags.json --repo demo-app
./bin/deadflag.js clean  --demo examples/demo-flags.json --repo demo-app   # answer y/N per flag; writes only local branches
```

In the snapshot, the checkout experiment is marked completed and change dates are older, so every verdict (SHIP WINNER, SHIP & REMOVE, REMOVE DEAD CODE, GHOST, ORPHAN, KEEP) shows up. In demo mode nothing is written to Flagsmith; archive steps only say what they would do.

## Where it stops for a person

| Step | On its own | Asks a person |
|---|:---:|:---:|
| Read Flagsmith (states, tags, overrides, experiments, results) and scan the code | ✅ | |
| Sort every flag and explain why | ✅ | |
| Pick the winner of an experiment | | ✅ in Flagsmith's *Complete experiment* dialog. deadflag reads that decision and never picks a winner from statistics |
| Change code (deterministic or AI-proposed) | | ✅ y/N per flag, after showing the diff |
| Keep a change | | ✅ only if the project's own typecheck passes (rolled back otherwise) |
| Merge | | ✅ it's a normal PR a human reviews |
| Archive the flag in Flagsmith | | ✅ asks again, and refuses while any code still uses the flag |

Without a terminal attached (CI, scripts), it changes nothing and only reports.

## What's different

- **It finishes experiments, not just stale flags.** A human completes the experiment in Flagsmith; deadflag ships that exact variant in code, deletes the losers, and puts the experiment results in the PR.
- **It finds ghost flags.** A flag the code calls but Flagsmith doesn't have silently evaluates to off, so the feature never shipped. That's a bug, not just debt.
- **The AI is checked, not trusted.** The codemod (TypeScript compiler API) only rewrites what it can prove; `--ai` handles only what it refuses, and deadflag rejects any proposal that still evaluates the flag, before the typecheck and your yes.
- **Free plan friendly.** Staleness comes from Flagsmith's `last_modified_in_any_environment`, so you don't need the paid Stale tag.

## For judges: where each criterion lives

| Criterion | Where to look |
|---|---|
| Flagsmith API, doing real work | [`src/flagsmith.ts`](src/flagsmith.ts): per-environment state, tags, overrides, experiments, results, rollout decision, archive |
| Saves real time | One command replaces the manual loop (open flag → find call sites → edit → PR → delete flag) for every flag at once |
| A human approves changes | [`src/cli.ts`](src/cli.ts) (`approve()` before every write, typecheck gate, refusal to retire while referenced); [`src/ui.ts`](src/ui.ts): no terminal, no changes |
| Clear output | The triage report, the diffs, and the PR descriptions with Flagsmith evidence ([PR #6](https://github.com/Yadui/togglewars/pull/6), [PR #8](https://github.com/Yadui/togglewars/pull/8)) |
| AI that stays in bounds | [`src/ai.ts`](src/ai.ts) and [`test/ai.test.ts`](test/ai.test.ts): bad, unsafe, unchanged and failed proposals never become changes |
| The experiment | [`docs/EXPERIMENT.md`](docs/EXPERIMENT.md): hypothesis, variants, metric, results, decision |
| Tests and CI | 23 tests in [`test/`](test/) (codemod, triage, AI gates, offline snapshot), run on every push by [CI](.github/workflows/ci.yml) |

## What it decides

deadflag reads every flag's live state in **every environment** from the Flagsmith Admin API, scans the repo for SDK calls (`isFeatureEnabled`, `hasFeature`, `getFeatureValue`, `getValue`), and sorts each flag into one bucket:

| Bucket | Rule | What deadflag does |
|---|---|---|
| **SHIP WINNER** | Multivariate flag whose Flagsmith experiment is **completed** with a rollout decision made in Flagsmith | Hard-codes the chosen variant's value, deletes the losers, and puts the experiment results in the PR |
| **SHIP & REMOVE** | ON with the same value in every environment, no overrides, unchanged for N days | Hard-codes the ON path (or inlines the value) and deletes the flag check |
| **REMOVE DEAD CODE** | OFF in every environment, no overrides, unchanged for N days | Deletes the code the flag guards |
| **GHOST** | Called in code, missing (or archived) in Flagsmith | Reports it. The call silently evaluates to OFF, which is usually a bug |
| **ORPHAN** | In Flagsmith, nothing in the repo mentions it | Offers to archive it |
| **KEEP** | Tagged permanent (kill switch), segment/identity overrides, differs between environments, changed recently, or an experiment still running (deadflag shows the current leader) | Nothing |

## Experiments: Round 04, finished

The demo includes a real Flagsmith Experimentation A/B test: `checkout_button_copy`, with control *"Buy now"* vs *"Complete purchase"* vs *"Pay securely"*, and `purchase` events as the metric. The app records exposures with `getExperimentFlag` and conversions with `trackEvent`.

- **While it runs**, triage says `KEEP: Experiment still running; complete_purchase leads (99% chance to win). End it in Flagsmith to ship`, using the results computed by Flagsmith's Bayesian engine.
- **When a human ends it in Flagsmith** and picks the winner, triage turns it into `SHIP WINNER`. deadflag never chooses the winner. It reads the **rollout decision** recorded in Flagsmith and maps it to the exact variant, so there is no guessing from statistics.
- `clean` then rewrites `(await flagsmith.getExperimentFlag('checkout_button_copy', user)).value` to `"Complete purchase"`, and the PR body carries the chance to win, the lift and the sample sizes.

![The demo experiment in Flagsmith: 99% winner probability](docs/img/flagsmith-experiment-results.webp)

Full write-up with the analysis and the decision dialog: [`docs/EXPERIMENT.md`](docs/EXPERIMENT.md).

> The demo experiment's traffic is **simulated** (`demo-app/scripts/simulate-traffic.ts`, the approach Flagsmith's own setup prompt suggests): 1,500 simulated users per run, each a real Flagsmith identity enrolled and bucketed by Flagsmith, converting at rates we chose. The enrolment, exposures, events and statistics are all real Flagsmith Experimentation. Only the users are fake.

## AI where the rules stop (`clean --ai`)

The codemod only rewrites what it can prove safe. Anything else, such as a flag stored in a variable, it hands to a human. With `--ai`, an LLM proposes a rewrite for exactly those cases, and **deadflag still decides**:

1. The model gets one file plus Flagsmith's verdict (the constant the flag now serves), and returns a structured answer: `safe`, `reason`, `new_content`.
2. deadflag re-parses the result. **If the flag is still evaluated anywhere, the proposal is rejected.** A "not safe" answer, an unchanged file or an API error also changes nothing.
3. The diff is labelled **AI-PROPOSED**, the project's own **typecheck** must pass, and **a human approves** it. The same gates apply to every change.
4. The commit and PR record that it was AI-assisted, which model proposed it, and its stated reason.

Rules handle what's provably safe; AI only handles what the rules refuse; nothing ships without the checks and a yes.

Providers (set one in `.env`): an **OpenAI-compatible endpoint**, such as a Microsoft Foundry / Azure OpenAI deployment (`OPENAI_API_KEY`, `OPENAI_BASE_URL`, `DEADFLAG_AI_MODEL`), the **Claude API** (`ANTHROPIC_API_KEY`), or **Claude on Microsoft Foundry** (`ANTHROPIC_FOUNDRY_API_KEY`, `ANTHROPIC_FOUNDRY_RESOURCE`). The demo used `gpt-6.2-sol` on Microsoft Foundry.

## Safety: why you can point this at a real codebase

- **A human approves every write.** It asks once per flag before creating a branch, and again before archiving in Flagsmith. Without a terminal attached (in CI, or when piped), it changes nothing.
- **All or nothing per flag.** If any call site is something the codemod doesn't understand (for example, the flag stored in a variable), the whole flag is marked *needs a human* and no files are touched, unless `--ai` proposes a rewrite that passes every gate.
- **Typecheck gate.** After rewriting, it runs the target project's own `tsc`. If that fails, it rolls back and commits nothing.
- **Retire only when the code is gone.** `retire` refuses while any file still references the flag. Archiving is reversible; `--delete` is opt-in.
- Staleness comes from Flagsmith's `last_modified_in_any_environment`, so it works on the **free plan** and on self-hosted, without the paid Stale tag.

## How it uses Flagsmith

| Flagsmith API | Used for |
|---|---|
| `GET /projects/{id}/features/?environment={env}` (per environment) | Live enabled state, value, segment and identity override counts, `last_modified_in_any_environment` |
| `GET /environments/?project={id}` | Comparing state across every environment |
| `GET /projects/{id}/tags/` | Permanent tags, which mark kill switches |
| `GET /environments/{key}/experiments/` | Experiment status, rollout decision and chosen variant |
| `GET /environments/{key}/experiments/{id}/results/` | Users, conversions, chance to win and lift per variant |
| `PATCH /projects/{id}/features/{id}/` `{is_archived: true}` | Retiring a flag (reversible) |
| `DELETE /projects/{id}/features/{id}/` | `retire --delete` |
| `PATCH /api/__future__/environments/{key}/features/{id}/` | Seeding the demo on v2-versioned environments |
| `POST .../mv-options/`, `.../experiment-metrics/`, `.../experiments/` + `/start/` | Seeding the demo A/B test |

The demo app (`demo-app/`) is a small store server that uses the Flagsmith Node SDK (`@flagsmith/nodejs` 9, with events enabled) for 9 flags, including the A/B test.

## Setup

Requires Node 22+, git, and the GitHub CLI (`gh`) if you use `--pr`.

```bash
git clone https://github.com/Yadui/togglewars && cd togglewars
npm install && (cd demo-app && npm install)
cp .env.example .env   # fill in FLAGSMITH_API_KEY and FLAGSMITH_PROJECT_ID
set -a && source .env && set +a
```

Seed a Flagsmith project with the demo flags and the A/B test (it needs at least two environments, one named Production):

```bash
npm run seed
```

Send simulated traffic to the experiment. This needs the Production environment's SDK key in `FLAGSMITH_ENVIRONMENT_KEY`:

```bash
(cd demo-app && npm run simulate)
```

Run the demo app itself with `(cd demo-app && npm start)`, then open `http://localhost:3000/?user=alice`.

Run it:

```bash
./bin/deadflag.js triage --repo demo-app --stale-days 0 --out report.md
./bin/deadflag.js clean  --repo demo-app --stale-days 0 --pr        # add --ai to let an LLM handle what the codemod refuses
./bin/deadflag.js retire holiday_banner_2025 --repo demo-app
```

`--stale-days 0` is only for the demo, because the seeded flags were created today. On a real project, keep the default of 30.

## Tests and CI

```bash
npm test            # 23 tests: codemod, triage, AI gates and the offline snapshot
npm run typecheck
```

- `.github/workflows/ci.yml` runs typecheck and tests on every push and PR.
- `.github/workflows/deadflag-report.yml` runs `deadflag triage` every Monday and posts the report as the job summary. Set the `FLAGSMITH_API_KEY` secret and the `FLAGSMITH_PROJECT_ID` variable. It is read-only: with no terminal attached, deadflag never changes anything.

## Project layout

```
src/flagsmith.ts   Admin API client (Cloud or self-hosted via FLAGSMITH_API_URL)
src/scan.ts        Finds SDK calls (TypeScript compiler API via ts-morph) and text mentions
src/triage.ts      The bucket rules above
src/ai.ts          --ai: LLM proposals (Claude or OpenAI-compatible) and the checks they must pass
src/rewrite.ts     Codemod: collapses if/else and ternaries, inlines values and experiment winners, removes unused lookups
src/cli.ts         triage / clean / retire, approval prompts, typecheck gate, git + PR
src/demo.ts        --demo: the same commands offline, from a Flagsmith snapshot
examples/demo-flags.json   Snapshot of the real demo project for --demo
demo-app/          A store server with 9 flags (one per triage case) and an A/B test
demo-app/scripts/simulate-traffic.ts   Simulated users for the demo experiment
scripts/seed.ts    Creates the demo flags and experiment in Flagsmith
scripts/reset-demo.ts   Puts the demo project back to its starting state
test/              node:test suites: codemod, triage, AI gates, offline snapshot
```

## Limits (honest list)

- The codemod handles TypeScript/JavaScript `if/else`, else-if chains, ternaries and `!flag` conditions. Anything else is marked for a human, or for `--ai`. The AI path is checked, but its output is only as good as the model, so review AI-PROPOSED diffs carefully.
- It scans one repo per run.
- SHIP WINNER needs an experiment that was ended in Flagsmith with a rollout decision. deadflag will not pick a winner from statistics alone.
- `getExperimentFlag` is rewritten only in the `(await getExperimentFlag(...)).value` form. A flag object stored in a variable is marked for a human.

## License

MIT
