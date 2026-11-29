# Demo video script (target: about 3.5 minutes)

## Before you hit record
```bash
set -a && source .env && set +a
npm run reset-demo                    # restores archived flags; fresh experiment if the last one ended
(cd demo-app && npm run simulate)     # only if reset-demo said "new checkout experiment running"
git switch main && git branch -D $(git branch --list "deadflag/*") 2>/dev/null; git status   # must be clean
gh auth status                        # needed for --pr
echo "$OPENAI_BASE_URL $DEADFLAG_AI_MODEL"   # --ai provider loaded (e.g. gpt-6.2-sol on Foundry)
```
Use a terminal with a large font (16–18pt) and a dark theme. Have the Flagsmith dashboard open on the **Dead Flag Society Demo** project, on its **Experiments** tab, in a second window.

---

## 0:00–0:25 · The problem
- Dashboard, Features list: "Ten flags. Which ones can I delete? Flagsmith can tag stale flags on paid plans, but actually removing one is a manual chore: find every call site, delete the right branch, open a PR, then delete the flag."
- Experiments tab: "And when an experiment ends, Flagsmith's own docs say: *clean up the flag and remove the losing variations.* By hand again."

## 0:25–1:10 · Triage
```bash
./bin/deadflag.js triage --repo demo-app --stale-days 0
```
Say: "`--stale-days 0` is only because the demo flags were created today." Then point at:
- **KEEP** `checkout_button_copy`: "The experiment is still running. deadflag reads Flagsmith's results: *complete_purchase leads with 99% chance to win*. It won't touch it until a human ends it."
- **GHOST** `recs_v2`: **slow down here.** "The code calls it, but it doesn't exist in Flagsmith, so the new recommendations have silently never shipped." Optional: show `curl localhost:3000` returning only one recommendation.
- **KEEP** `maintenance_mode` (permanent kill switch) and `dark_mode` (on in Dev only): "It knows what not to touch."

## 1:10–1:35 · A human ends the experiment
- In Flagsmith (**Production** → Experiments → *Checkout button copy*), show the green **"99% Winner Probability Confirmed"** banner. Point at the interval chart: "Both new copies beat control, but pay_securely's interval starts at 3%, nearly zero. complete_purchase starts at 16.8%. That's the safer bet."
- Click **End Experiment**. The dialog offers three choices: *Roll out control*, *Roll out a variant*, or *Turn the flag off*. Say: "This is the human decision. deadflag reads exactly this choice, and never second-guesses it."
- Choose **Roll out a variant → complete_purchase**, then click **Complete experiment**. This can't be undone; `npm run reset-demo` and `npm run simulate` are how you rehearse again.

## 1:35–2:50 · Clean, with a human approving every change
```bash
./bin/deadflag.js clean --repo demo-app --stale-days 0 --pr --ai
```
- `checkout_button_copy`: **SHIP WINNER**. Show the diff (the experiment lookup becomes `"Complete purchase"`), answer **y**, then "typecheck passed" and the PR link.
- `new_checkout_flow`: the if/else collapses. Answer **y**.
- `search_autocomplete`: **the AI moment. Slow down here.** First the codemod refuses: "The flag is stored in a variable, so the rules can't prove which branch runs." Then: "With `--ai`, an LLM proposes a rewrite, but deadflag still decides." When the **AI-PROPOSED** diff appears, say: "deadflag checked the flag is gone from the result; now the typecheck has to pass, and I have to approve it." Answer **y**, then point at `✓ typecheck passed`. The model call takes a little while, so keep talking through it.
- `legacy_pdf_invoices`: answer **n**. "I'm in control. Nothing happens without a yes."
- The rest: answer **n**, except the orphan `paypal_express`: answer **y** to archive it.
- Open the winner PR on GitHub and scroll the body: verdict, chance to win, lift, sample sizes.

## 2:50–3:25 · Merge, retire, close
- Merge the PR on GitHub, then `git pull`.
```bash
./bin/deadflag.js retire checkout_button_copy --repo demo-app
```
- Answer **y**. Dashboard: the flag is gone from the list.
- Close: "Flagsmith runs the experiment and finds the dead flags. deadflag finishes the job: the winner shipped, the losing code deleted, the flag retired, with a human approving every step. Free plan, cloud or self-hosted."

---

## If something goes wrong on camera
- **"working tree has uncommitted changes"**: `git stash` or commit, then rerun.
- **PR not opened**: the branch is still committed locally. Run `gh auth login`, then `git push -u origin <branch>` and `gh pr create`.
- **Experiment shows "no results computed yet"**: click **Refresh results** in Flagsmith (at most every 5 minutes), wait, then rerun triage.
