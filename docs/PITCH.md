# Dead Flag Society: pitch (draft)

> Planning notes written on Nov 23, before hacking started (rule 04 allows ideas, notes and research beforehand). The build started Nov 26 and changed in places: it uses the Admin API rather than MCP, adds experiment-aware **SHIP WINNER**, and the track is final: **Track 02**. The README is the source of truth.

## One line
Flagsmith tells you which flags are dead and where they are in the code. We finish the job: an agent that turns each dead flag into a reviewed cleanup PR and retires the flag after merge. A human approves every step.

## The gap (checked against Flagsmith's own docs, Nov 23)
- **Stale Flag Detection** tags flags that haven't changed in N days. It is available only on the Scale-up and Enterprise plans and needs Feature Versioning turned on.
- **Code References** (a GitHub Action) records the file and line of each flag usage.
- The cleanup itself is still manual, as the docs describe it: *"filter by Stale tag → open each feature → use Code References to find call sites → remove the flag from the codebase → delete the flag in Flagsmith."*
- Flagsmith detects stale flags. Nothing turns that detection into a cleanup. That missing step is what we build.

## What the agent does
1. **Collect**: list flags and their state in each environment, version history, code references, evaluation data, and experiment results, using the Flagsmith MCP server or Admin API.
2. **Triage** each flag into one of these buckets, with the evidence for each:
   - `ship-and-remove`: an experiment ended with a clear winner, or the flag has been at 100% everywhere for N days. Hard-code the winning value.
   - `remove-dead-branch`: the flag is off everywhere for N days. Delete the code it guards.
   - `ghost`: the flag is referenced in code but missing from Flagsmith, so it always falls back to the default. This is a bug risk.
   - `orphan`: the flag exists in Flagsmith but has zero code references. Archive it.
   - `keep`: a kill switch or plan gate. Suggest a permanent tag.
3. **Propose**: show a triage report. The human approves or rejects each flag.
4. **Act**: open one PR per approved flag that collapses the branch. Typecheck and tests must pass.
5. **Retire**: after the PR merges, archive or delete the flag in Flagsmith. This also needs approval.

## Why it's more than one demo (how it scales)
- **Multi-repo**: it builds on Code References, which already covers several repositories per project.
- **Language-agnostic detection**: it uses Flagsmith's reference data instead of a scanner of our own. Only the code rewrite step is language-specific (v1 handles TS/JS).
- **Runs unattended in CI**: a weekly scheduled job posts the triage report as an issue. Humans approve there.
- **Works for open-source self-hosted users** _(to verify)_: built-in stale detection is limited to paid plans. Our agent works out staleness from version and audit history, so self-hosted OSS users get it too.

## Positioning
Flagsmith's own setup prompt already does "set up an experiment from a prompt", so a lot of Track 02 entries will rebuild it. **Everyone builds the setup. We build the teardown.** Round 04 says "ship the winner"; we also remove the losing code and retire the flag.

## Track decision (rules: ONE track per team)
- **Default: Track 02.** It meets all four of the track's criteria natively.
- **Switch to Track 03 only if** open-source self-hosted Flagsmith lacks Stale Flag Detection. In that case "bring paid-tier flag cleanup to self-hosters" makes self-hosting the core of the project rather than a deployment detail.
- Decide by **Nov 25, end of day**. No re-litigating after that.

## How it fits the tracks
| Track 02 criterion | Our answer |
|---|---|
| Flagsmith CLI, API or MCP server | The MCP server for reads, the Admin API for archiving |
| Saves real time | Measured: manual cleanup of N flags vs the agent (timed in the demo) |
| Human approves changes | Per-flag approval before the PR, and again before archiving |
| Clear output | Triage report with evidence, plus PRs that state why each flag is safe to remove |

Track 03 angle: run against self-hosted Flagsmith with the self-hosted MCP container, and package as a reusable GitHub Action.

## Demo story (3 min)
1. **Problem (30s)**: a sample repo with 12 flags. Show the Stale tag and the manual 6-step cleanup from the docs.
2. **Run (60s)**: the agent's triage report. One experiment ended with a 96% win probability, two flags are dead, one ghost flag is a hidden bug.
3. **Approve (60s)**: approve 3 flags, open the PRs, show a diff that collapses `if (flags.isEnabled(...))`, and CI passes.
4. **Retire (30s)**: merge, the flag is archived in Flagsmith, done. End on time saved.

## Risks to kill before Nov 26
- [x] Rules: one track only (rule 05). Main coding starts after Nov 26 08:00 IST (rule 04)
- [ ] Is Stale Flag Detection / Code References available in open-source self-hosted? (ask at the webinar; decides 02 vs 03)
- [ ] Is a feature-delete or archive endpoint available via the Admin API? It is not in the MCP tool catalogue.
- [ ] Can code references be read on the free or self-hosted tier?
- [ ] Pricing (flagsmith.com/pricing, Nov 23): audit logs are a Scale-Up feature, and the free plan has 1 project and 1 member. Check what history data the **free** plan's API exposes, because the fallback staleness heuristic depends on it
- [ ] Use the Stale tag when it exists and fall back to our own heuristic otherwise. Pitch the project as complementary to the paid tier, never as a free replacement for it (the sponsor is judging)
- [ ] Code rewrite safety: v1 handles only simple `if/else` and ternary patterns. Anything else gets marked "manual" and is never guessed.
