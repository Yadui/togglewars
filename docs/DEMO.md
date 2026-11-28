# Demo video script (target: 3 minutes)

Record in a terminal with a large font. Run `npm run seed` first and start from a clean `main`.

## 0:00–0:30 · The problem
- Flagsmith dashboard: 9 flags. "Which of these can I delete? Flagsmith can tag stale ones, but deleting them is still all manual."
- Show the 6-step manual cleanup from Flagsmith's own docs. "Nobody does this, so flags pile up."

## 0:30–1:15 · Triage
- `./bin/deadflag.js triage --repo demo-app --stale-days 0`
- Point out:
  - **SHIP & REMOVE** `new_checkout_flow`: ON in Dev and Prod
  - **GHOST** `recs_v2`: the code calls it, but it doesn't exist in Flagsmith, so the new recommendations have silently never shipped. Pause on this; it's a real bug.
  - **KEEP** `maintenance_mode` (permanent tag) and `dark_mode` (on in Dev only). "It knows what not to touch."

## 1:15–2:30 · Clean with a human approving
- `./bin/deadflag.js clean --repo demo-app --stale-days 0 --pr`
- `new_checkout_flow`: show the diff collapsing the if/else, answer **y**, "typecheck passed", PR link.
- `search_autocomplete`: "Needs a human: the codemod refuses to guess."
- `legacy_pdf_invoices`: answer **n**. "I'm in control."
- Orphan `paypal_express`: answer **y**, then show it archived in the dashboard.
- Open the PR on GitHub and show the evidence in its body.

## 2:30–3:00 · Retire and close
- Merge the PR, `git pull`, then `./bin/deadflag.js retire new_checkout_flow --repo demo-app` and answer **y**.
- Dashboard: the flag is gone.
- Close: "Flagsmith finds dead flags. deadflag removes them. Free plan, self-hosted or cloud, with a human in charge of every change."
