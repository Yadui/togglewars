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
- OBS: two scenes, **Browser** and **Terminal**, each with its own Window Capture source. Set hotkeys to switch between them.

---

Each beat says which **OBS scene** to be on, what to **show**, and what to **say**.

## 0:00–0:10 · Intro
**Scene:** Browser, tab 1 (Features)

**Show this:**
- The Flagsmith Features list for *Dead Flag Society Demo → Production*.

**Say this:**
> "I'm <your name>. This is deadflag, for Track 02, AI Agents and Feature Flags."

## 0:10–0:30 · The problem
**Scene:** Browser, tab 1, then tab 2

**Show this:**
- Tab 1: scroll the Features list slowly.
- Tab 2: the *Checkout button copy* experiment page.

**Say this:**
> "Ten flags. Which ones can I delete? Flagsmith can tag stale flags on paid plans, but removing one is a manual chore: find every call site, delete the right branch, open a PR, then delete the flag. Almost nobody does it, so dead flags pile up."
>
> (on tab 2) "And when an experiment ends, Flagsmith's own docs say: clean up the flag and remove the losing variations. By hand, again."
>
> **"Flagsmith finds dead flags. deadflag removes them."**

## 0:30–0:45 · Run triage
**Scene:** Terminal

**Show this:**
```bash
./bin/deadflag.js triage --repo demo-app --stale-days 0
```
- Point at the summary line: *10 flags scanned · 7 need action*.

**Say this:**
> "deadflag reads every flag's live state in every environment from the Flagsmith API, and scans the code for every place each flag is used. `--stale-days 0` is only because these flags were created today; the default is 30 days."

## 0:45–1:00 · The ghost flag (slow down here)
**Scene:** Terminal

**Show this:**
- Scroll to **GHOST `recs_v2`**.

**Say this:**
> "This one's a real bug. The code calls `recs_v2`, but that flag doesn't exist in Flagsmith. It silently evaluates to off, so the new recommendations have never shipped, and nobody noticed. You only find that by comparing the code with Flagsmith."

## 1:00–1:15 · What it won't touch
**Scene:** Terminal

**Show this:**
- **KEEP `checkout_button_copy`**, **KEEP `maintenance_mode`**, **KEEP `dark_mode`**.

**Say this:**
> "The experiment is still running. deadflag reads Flagsmith's results, complete_purchase leads with 99% chance to win, and it won't touch it until a human ends the experiment. The kill switch is tagged permanent, and dark mode is still rolling out. It knows what not to touch."

## 1:15–1:35 · The experiment result
**Scene:** Browser, tab 2

**Show this:**
- The green **"99% Winner Probability Confirmed"** banner.
- Scroll to the interval chart; point at the start of each bar.

**Say this:**
> "Here's the experiment in Flagsmith. Both new copies beat control. But pay_securely's interval starts at 3%, almost zero. complete_purchase starts at 16.8%, so that's the safer bet."

## 1:35–1:50 · A human ends it
**Scene:** Browser, tab 2

**Show this:**
- Click **End Experiment**. Show the three options.
- Choose **Roll out a variant → complete_purchase** → **Complete experiment**.

**Say this:**
> "Three choices: roll out control, roll out a variant, or turn the flag off. I roll out complete_purchase."
>
> **"The decision is made by a human, in Flagsmith. deadflag reads it and finishes the job in code."**

## 1:50–2:10 · Clean: ship the winner
**Scene:** Terminal

**Show this:**
```bash
./bin/deadflag.js clean --repo demo-app --stale-days 0 --pr --ai
```
- `checkout_button_copy` is now **SHIP WINNER**. Show the diff, answer **y**, wait for `✓ typecheck passed` and the PR link.

**Say this:**
> "Now it's SHIP WINNER. It read my decision from Flagsmith. The experiment lookup becomes the winning copy. Every change has to pass the project's own typecheck, and nothing happens without my yes. And there's the PR."

## 2:10–2:25 · Clean: the easy ones
**Scene:** Terminal

**Show this:**
- `free_shipping_threshold`: answer **n**.
- `new_checkout_flow`: show the if/else collapsing, answer **y**.

**Say this:**
> "This one's on everywhere, so the old checkout path is dead code. The if/else collapses to the new checkout. Yes."

## 2:25–3:00 · The AI moment (slow down here)
**Scene:** Terminal

**Show this:**
- `search_autocomplete`: the **"Needs a human"** line.
- *"Asking gpt-6.2-sol via Microsoft Foundry…"*. **The model takes a while; keep talking.**
- The **AI-PROPOSED** diff. Answer **y**, then point at `✓ typecheck passed`.

**Say this:**
> "Here the rules give up. The flag is stored in a variable, so the codemod can't prove which branch runs, and it won't guess."
>
> (while waiting) "With `--ai`, a model, here gpt-6.2-sol on Microsoft Foundry, proposes a rewrite. But deadflag still decides: it re-checks the result, and if the flag is still evaluated anywhere, the proposal is thrown out."
>
> (when the diff appears) "The flag is gone from the result. Now the typecheck has to pass, and I have to approve it. Yes."
>
> **"Rules handle what's provably safe. AI only handles what the rules refuse. Nothing ships without the checks and my yes."**

## 3:00–3:15 · Clean: saying no, and the orphan
**Scene:** Terminal

**Show this:**
- `holiday_banner_2025`: answer **n**.
- `legacy_pdf_invoices`: answer **n**.
- `paypal_express` (ORPHAN): answer **y**.

**Say this:**
> "I'm in control: no, no. And this flag isn't used by any code at all, so it's archived in Flagsmith. Archiving can be undone."

## 3:15–3:35 · The PRs
**Scene:** Browser, tab 3 (GitHub pull requests)

**Show this:**
- Open **"Ship experiment winner complete_purchase…"** and scroll the body: verdict, chance to win, lift, users per variant.
- Briefly open the `search_autocomplete` PR and show the **AI-assisted** note.
- Back on the winner PR: click **Merge**.

**Say this:**
> "Every PR carries its evidence from Flagsmith: the verdict, the chance to win, the lift, the sample sizes. The AI one says which model proposed it and which checks it passed. I'll merge the winner."

## 3:35–3:50 · Retire the flag
**Scene:** Terminal, then Browser tab 1

**Show this:**
```bash
git pull
./bin/deadflag.js retire checkout_button_copy --repo demo-app
```
- Answer **y**. Then Browser tab 1: refresh Features. The flag is gone.

**Say this:**
> "Last step: retire. It checks that no code references the flag any more, then asks. Yes. And it's gone from Flagsmith."

## 3:50–4:00 · Close
**Scene:** Browser tab 1, or Terminal

**Show this:**
- The clean Features list (or the terminal summary).

**Say this:**
> "Flagsmith runs the experiment and finds the dead flags. deadflag finishes the job: the winner shipped, the losing code deleted, the flag retired, with a human approving every step. Works on the free plan, cloud or self-hosted."
>
> **"Flagsmith finds dead flags. deadflag removes them."**

---

## Rehearsal (without burning the experiment)
Run the same beats, but **skip 1:35–1:50 (don't click End Experiment), and skip the merge and retire (3:15–3:50)**. `checkout_button_copy` then stays **KEEP**, so `clean` asks one question fewer: free_shipping **n**, new_checkout **y**, search **y**, holiday **n**, legacy **n**, orphan **y**. Then reset with the "Before every take" commands.

## If something goes wrong on camera
- **"working tree has uncommitted changes"**: `git stash`, then rerun.
- **"already exists from an earlier run: skipping"**: you skipped the reset. Stop, run the reset commands, then retake.
- **PR not opened**: the branch is committed locally. Run `gh auth status` (it must be Yadui), then `git push -u origin <branch> && gh pr create --fill --head <branch>`.
- **AI step says "AI request failed"**: check the `OPENAI_*` and `DEADFLAG_AI_MODEL` lines in `.env`, then `set -a && source .env && set +a`.
- **Experiment shows "no results computed yet"**: click **Refresh** on the experiment page (at most every 5 minutes), wait, rerun triage.
- **Experiment completed by accident**: `npm run reset-demo`, then `(cd demo-app && npm run simulate)`. You're back in about 3 minutes.
