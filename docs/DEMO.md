# Demo video script (target: about 4 minutes)

Three lines to land, word for word:
1. *"Flagsmith finds dead flags. deadflag removes them."*
2. *"The decision is made by a human, in Flagsmith. deadflag reads it and finishes the job in code."*
3. *"Rules handle what's provably safe. AI only handles what the rules refuse. Nothing ships without the checks and my yes."*

---

## Before every take (reset to a clean start)
```bash
git switch main && git pull && npm install
set -a && source .env && set +a
npm run reset-demo                    # restores archived flags; fresh experiment if the last one ended
(cd demo-app && npm run simulate)     # only if reset-demo said "new checkout experiment running" (~2 min)
```
Remove cleanup branches left over from an earlier take, both local and on GitHub (deleting the remote branch also closes its PR):
```bash
git branch -D $(git branch --list "deadflag/*") 2>/dev/null
for b in $(git ls-remote --heads origin 'deadflag/*' | awk '{print $2}' | sed 's#refs/heads/##'); do git push origin --delete "$b"; done
```
Check:
```bash
git status                                  # must be clean
gh auth status                              # active account must be Yadui (needed for --pr)
echo "$DEADFLAG_AI_MODEL $OPENAI_BASE_URL"  # --ai provider loaded (gpt-6.2-sol on Foundry)
```

**Screen setup**
- Terminal: large font (16–18pt), dark theme. **Don't resize the window while recording**; resizing makes prompts redraw twice.
- Browser tab 1: Flagsmith, **Dead Flag Society Demo → Production → Features**.
- Browser tab 2: Flagsmith, **Production → Experiments → Checkout button copy**.
- Browser tab 3: https://github.com/Yadui/togglewars/pulls

---

## 0:00–0:30 · The problem
- Say: "I'm <your name>. This is deadflag, for Track 02, AI Agents and Feature Flags."
- **Tab 1** (Features): "Ten flags. Which ones can I delete? Flagsmith can tag stale flags on paid plans, but removing one is a manual chore: find every call site, delete the right branch, open a PR, then delete the flag. Almost nobody does it, so dead flags pile up."
- **Tab 2** (Experiments): "And when an experiment ends, Flagsmith's own docs say *clean up the flag and remove the losing variations.* By hand, again."
- Say: **"Flagsmith finds dead flags. deadflag removes them."**

## 0:30–1:15 · Triage
```bash
./bin/deadflag.js triage --repo demo-app --stale-days 0
```
- "`--stale-days 0` is only because the demo flags were created today; the default is 30."
- Point at the summary line: *10 flags scanned · 7 need action*.
- **GHOST `recs_v2`. Slow down here.** "The code calls this flag, but it doesn't exist in Flagsmith. It silently evaluates to off, so the new recommendations have never shipped. That's a real bug, found by comparing code with Flagsmith."
- **KEEP `checkout_button_copy`**: "The experiment is still running. deadflag reads Flagsmith's results, *complete_purchase leads with 99% chance to win*, and won't touch it until a human ends it."
- **KEEP `maintenance_mode`** (permanent kill switch) and **`dark_mode`** (on in Dev only): "It knows what not to touch."

## 1:15–1:45 · A human ends the experiment
- **Tab 2.** Show the green **"99% Winner Probability Confirmed"** banner, then the interval chart: "Both new copies beat control. pay_securely's interval starts at 3%, nearly zero. complete_purchase starts at 16.8%, so that's the safer bet."
- Click **End Experiment**. "Three choices: roll out control, roll out a variant, or turn the flag off. This is the human decision."
- Choose **Roll out a variant → complete_purchase** → **Complete experiment**.
- Say: **"The decision is made by a human, in Flagsmith. deadflag reads it and finishes the job in code."**

## 1:45–3:15 · Clean, with a human approving every change
```bash
./bin/deadflag.js clean --repo demo-app --stale-days 0 --pr --ai
```
It scrolls the triage report first (checkout_button_copy is now **SHIP WINNER**), then asks about each flag **in this order**:

| # | Flag | Answer | Say |
|---|---|---|---|
| 1 | `checkout_button_copy` (SHIP WINNER) | **y** | "It read my decision from Flagsmith. The experiment lookup becomes the winning copy, the typecheck passes, and the PR opens." |
| 2 | `free_shipping_threshold` | **n** | (nothing; keep moving) |
| 3 | `new_checkout_flow` | **y** | "On everywhere, so the if/else collapses to the new checkout." |
| 4 | `search_autocomplete` | **y** | **The AI moment, see below.** |
| 5 | `holiday_banner_2025` | **n** | — |
| 6 | `legacy_pdf_invoices` | **n** | "I'm in control. Nothing happens without a yes." |
| 7 | `paypal_express` (ORPHAN) | **y** | "No code uses it, so it's archived in Flagsmith. Archiving can be undone." |

**The AI moment (#4). Slow down.**
1. The codemod refuses: "The flag is stored in a variable, so the rules can't prove which branch runs. It won't guess."
2. *"Asking gpt-6.2-sol via Microsoft Foundry…"* **The model takes a while. Talk through the pause:** "With `--ai`, an LLM proposes a rewrite, but deadflag still decides. It re-checks the result, and if the flag is still evaluated anywhere, the proposal is rejected."
3. When **AI-PROPOSED** appears: "The flag is gone from the result. Now the typecheck has to pass, and I have to approve it." Answer **y**, then point at `✓ typecheck passed`.
4. Say: **"Rules handle what's provably safe. AI only handles what the rules refuse. Nothing ships without the checks and my yes."**

Then **tab 3** (GitHub): open the **"Ship experiment winner complete_purchase"** PR and scroll the body: verdict, chance to win, lift, users per variant. Briefly open the `search_autocomplete` PR to show the **AI-assisted** note.

## 3:15–4:00 · Merge, retire, close
- Merge the **winner PR** on GitHub. Then:
```bash
git pull
./bin/deadflag.js retire checkout_button_copy --repo demo-app
```
- "It checks no code references the flag any more, then asks." Answer **y**.
- **Tab 1** (Features, refresh): the flag is gone.
- Close: "Flagsmith runs the experiment and finds the dead flags. deadflag finishes the job: the winner shipped, the losing code deleted, the flag retired, with a human approving every step. Works on the free plan, cloud or self-hosted." Then end on: **"Flagsmith finds dead flags. deadflag removes them."**

---

## Rehearsal (without burning the experiment)
Run the same steps, but **skip "A human ends the experiment" and don't merge anything**. `checkout_button_copy` then stays **KEEP**, so `clean` asks one question fewer: free_shipping **n**, new_checkout **y**, search **y**, holiday **n**, legacy **n**, orphan **y**. Then reset with the "Before every take" commands.

## If something goes wrong on camera
- **"working tree has uncommitted changes"**: `git stash`, then rerun.
- **"already exists from an earlier run: skipping"**: you skipped the reset. Stop, run the reset commands, then retake.
- **PR not opened**: the branch is committed locally. Run `gh auth status` (it must be Yadui), then `git push -u origin <branch> && gh pr create --fill --head <branch>`.
- **AI step says "AI request failed"**: check the `OPENAI_*` and `DEADFLAG_AI_MODEL` lines in `.env`, then `set -a && source .env && set +a`.
- **Experiment shows "no results computed yet"**: click **Refresh** on the experiment page (at most every 5 minutes), wait, rerun triage.
- **Experiment completed by accident**: `npm run reset-demo`, then `(cd demo-app && npm run simulate)`. You're back in about 3 minutes.
