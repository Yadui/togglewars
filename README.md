# deadflag

**Flagsmith tells you which flags are dead. deadflag removes them.**

Feature flags are meant to be temporary, but most of them never get deleted. Flagsmith can tag stale flags (on the Scale-Up and Enterprise plans) and show where they're used (Code References). The cleanup is still manual: open each flag, find the call sites, delete the right branch, open a PR, and remember to delete the flag after merge. Almost nobody does all of that, so flags pile up as dead code.

`deadflag` is an agent that does the cleanup, and a human approves every change it makes.

```
deadflag triage   →  every flag in your Flagsmith project, sorted into a bucket with evidence
deadflag clean    →  per flag: show the diff → you approve → typecheck → branch + PR
deadflag retire   →  after merge: confirm zero references → you approve → archive in Flagsmith
```

> TGGLEWARS: Flagsmith Experimentation Hackathon · **Track 02: AI Agents & Feature Flags** · team Dead Flag Society

## What it decides

deadflag reads every flag's live state in **every environment** from the Flagsmith Admin API, scans the repo for SDK calls (`isFeatureEnabled`, `hasFeature`, `getFeatureValue`, `getValue`), and sorts each flag into one bucket:

| Bucket | Rule | What deadflag does |
|---|---|---|
| **SHIP & REMOVE** | ON with the same value in every environment, no overrides, unchanged for N days | Hard-codes the ON path (or inlines the value) and deletes the flag check |
| **REMOVE DEAD CODE** | OFF in every environment, no overrides, unchanged for N days | Deletes the code the flag guards |
| **GHOST** | Called in code, missing (or archived) in Flagsmith | Reports it. The call silently evaluates to OFF, which is usually a bug |
| **ORPHAN** | In Flagsmith, nothing in the repo mentions it | Offers to archive it |
| **KEEP** | Tagged permanent (kill switch), segment/identity overrides, differs between environments, multivariate, or changed recently | Nothing |

## Safety: why you can point this at a real codebase

- **A human approves every write.** It asks once per flag before creating a branch, and again before archiving in Flagsmith. Without a terminal attached (in CI, or when piped), it changes nothing.
- **All or nothing per flag.** If any call site is something the codemod doesn't understand (for example, the flag stored in a variable), the whole flag is marked *needs a human* and no files are touched.
- **Typecheck gate.** After rewriting, it runs the target project's own `tsc`. If that fails, it rolls back and commits nothing.
- **Retire only when the code is gone.** `retire` refuses while any file still references the flag. Archiving is reversible; `--delete` is opt-in.
- Staleness comes from Flagsmith's `last_modified_in_any_environment`, so it works on the **free plan** and on self-hosted, without the paid Stale tag.

## How it uses Flagsmith

| Flagsmith API | Used for |
|---|---|
| `GET /projects/{id}/features/?environment={env}` (per environment) | Live enabled state, value, segment and identity override counts, `last_modified_in_any_environment` |
| `GET /environments/?project={id}` | Comparing state across every environment |
| `GET /projects/{id}/tags/` | Permanent tags, which mark kill switches |
| `PATCH /projects/{id}/features/{id}/` `{is_archived: true}` | Retiring a flag (reversible) |
| `DELETE /projects/{id}/features/{id}/` | `retire --delete` |
| `PATCH /api/__future__/environments/{key}/features/{id}/` | Seeding the demo on v2-versioned environments |

The demo app (`demo-app/`) is a small store server that uses the Flagsmith Node SDK (`flagsmith-nodejs`) for 8 flags.

## Setup

Requires Node 22+, git, and the GitHub CLI (`gh`) if you use `--pr`.

```bash
git clone https://github.com/Yadui/togglewars && cd togglewars
npm install && (cd demo-app && npm install)
cp .env.example .env   # fill in FLAGSMITH_API_KEY and FLAGSMITH_PROJECT_ID
set -a && source .env && set +a
```

Seed a Flagsmith project with the demo flags (it needs at least two environments, e.g. Development and Production):

```bash
npm run seed
```

Run it:

```bash
./bin/deadflag.js triage --repo demo-app --stale-days 0 --out report.md
./bin/deadflag.js clean  --repo demo-app --stale-days 0 --pr
./bin/deadflag.js retire holiday_banner_2025 --repo demo-app
```

`--stale-days 0` is only for the demo, because the seeded flags were created today. On a real project, keep the default of 30.

In CI, `deadflag triage --out report.md` produces a Markdown report you can post as a weekly issue. It never changes anything without a terminal.

## Project layout

```
src/flagsmith.ts   Admin API client (Cloud or self-hosted via FLAGSMITH_API_URL)
src/scan.ts        Finds SDK calls (TypeScript compiler API via ts-morph) and text mentions
src/triage.ts      The bucket rules above
src/rewrite.ts     Codemod: collapses if/else and ternaries, inlines values, removes unused flag lookups
src/cli.ts         triage / clean / retire, approval prompts, typecheck gate, git + PR
demo-app/          A store server with 8 flags, one per triage case
scripts/seed.ts    Creates the demo flags in Flagsmith
```

## Limits (honest list)

- The codemod handles TypeScript/JavaScript `if/else`, else-if chains, ternaries and `!flag` conditions. Anything else is marked for a human.
- It scans one repo per run.
- Multivariate flags are always KEEP. Next step: read the experiment result and, when one variant clearly won, ship that variant.

## License

MIT
