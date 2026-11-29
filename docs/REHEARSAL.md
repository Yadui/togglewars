# Rehearsal script (practice run, safe to repeat)

This is the real demo from [`DEMO.md`](DEMO.md) with the two irreversible steps taken out:
- **The experiment is NOT ended.** You open the dialog and cancel, so `checkout_button_copy` stays **KEEP**.
- **Nothing is merged and nothing is retired.** The PRs are opened, looked at, then deleted in the cleanup.

So `clean` asks **one question fewer** than in the real take. Run this once or twice, timing yourself, then record with `DEMO.md`.

---

## Before you start
```bash
git switch main && git pull && npm install
set -a && source .env && set +a
npm run reset-demo                    # should say: checkout experiment is running; left alone
git branch -D $(git branch --list "deadflag/*") 2>/dev/null
git status                            # must be clean
gh auth status                        # active account must be Yadui
echo "$DEADFLAG_AI_MODEL $OPENAI_BASE_URL"
```
Open the same three browser tabs and the two OBS scenes as in `DEMO.md`. Recording is optional; a practice recording is a good way to check audio and font size.

---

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
> "deadflag reads every flag's live state in every environment from the Flagsmith API, and scans the code for every place each flag is used. `--stale-days 0` is only because these flags were created today; the default is 30 days. Everything here comes from Flagsmith's API: each flag's state in every environment, its tags, its overrides, when it last changed, and the experiment results."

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

## 1:35–1:50 · A human ends it (REHEARSAL: open the dialog, then CANCEL)
**Scene:** Browser, tab 2

**Show this:**
- Click **End Experiment**. Show the three options.
- Select **Roll out a variant → complete_purchase**.
- **Click Cancel. Do NOT click Complete experiment.**

**Say this:**
> "Three choices: roll out control, roll out a variant, or turn the flag off. I roll out complete_purchase."
>
> **"The decision is made by a human, in Flagsmith. deadflag reads it and finishes the job in code."**

*(In the real take, deadflag would now show SHIP WINNER. In this rehearsal it stays KEEP, and the next beat starts one question later.)*

## 1:50–2:10 · Clean: the easy ones
**Scene:** Terminal

**Show this:**
```bash
./bin/deadflag.js clean --repo demo-app --stale-days 0 --pr --ai
```
- `free_shipping_threshold`: answer **n**.
- `new_checkout_flow`: show the if/else collapsing, answer **y**, wait for `✓ typecheck passed` and the PR link.

**Say this:**
> "Every change has to pass the project's own typecheck, and nothing happens without my yes. This one's on everywhere, so the old checkout path is dead code. The if/else collapses to the new checkout. Yes. And there's the PR."

## 2:10–2:45 · The AI moment (slow down here)
**Scene:** Terminal

**Show this:**
- `search_autocomplete`: the **"Needs a human"** line.
- *"Asking gpt-6.2-sol via Microsoft Foundry…"*. **The model takes a while; practise talking through it.**
- The **AI-PROPOSED** diff. Answer **y**, then point at `✓ typecheck passed`.

**Say this:**
> "Here the rules give up. The flag is stored in a variable, so the codemod can't prove which branch runs, and it won't guess."
>
> (while waiting) "With `--ai`, a model, here gpt-6.2-sol on Microsoft Foundry, proposes a rewrite. But deadflag still decides: it re-checks the result, and if the flag is still evaluated anywhere, the proposal is thrown out."
>
> (when the diff appears) "The flag is gone from the result. Now the typecheck has to pass, and I have to approve it. Yes."
>
> **"Rules handle what's provably safe. AI only handles what the rules refuse. Nothing ships without the checks and my yes."**

## 2:45–3:00 · Clean: saying no, and the orphan
**Scene:** Terminal

**Show this:**
- `holiday_banner_2025`: answer **n**.
- `legacy_pdf_invoices`: answer **n**.
- `paypal_express` (ORPHAN): answer **y**.

**Say this:**
> "I'm in control: no, no. And this flag isn't used by any code at all, so it's archived in Flagsmith. Archiving can be undone."

## 3:00–3:20 · The PRs (REHEARSAL: look, don't merge)
**Scene:** Browser, tab 3 (GitHub pull requests)

**Show this:**
- Open the `new_checkout_flow` PR and scroll the body: the verdict and the evidence from Flagsmith.
- Open the `search_autocomplete` PR and show the **AI-assisted** note.
- **Don't merge anything.**

**Say this:**
> "Every PR carries its evidence from Flagsmith. The AI one says which model proposed it and which checks it passed."

## 3:20–3:35 · Retire (REHEARSAL: show the guard instead)
**Scene:** Terminal

**Show this:**
```bash
./bin/deadflag.js retire new_checkout_flow --repo demo-app
```
- It **refuses**, because the PR isn't merged, so the flag is still in the code.

**Say this:**
> "Retire won't delete a flag while any code still uses it. Once the PR is merged, it asks, and archives the flag."

*(In the real take you merge the winner PR first, and retire succeeds.)*

## 3:35–3:45 · Close
**Scene:** Browser tab 1, or Terminal

**Say this:**
> "Flagsmith runs the experiment and finds the dead flags. deadflag finishes the job: the winner shipped, the losing code deleted, the flag retired, with a human approving every step. Works on the free plan, cloud or self-hosted."
>
> **"Flagsmith finds dead flags. deadflag removes them."**

---

## After the rehearsal: reset everything
```bash
git switch main
git branch -D $(git branch --list "deadflag/*") 2>/dev/null
for b in $(git ls-remote --heads origin 'deadflag/*' | awk '{print $2}' | sed 's#refs/heads/##'); do git push origin --delete "$b"; done
npm run reset-demo        # un-archives paypal_express; should say the experiment is running, left alone
git status                # must be clean
```
Deleting the remote branches also closes the rehearsal PRs on GitHub.

## Check yourself before recording
- [ ] Did it fit in about 4 minutes? (The real take adds the SHIP WINNER, merge and retire steps, about 30–40 s more.)
- [ ] Did you keep talking through the AI pause?
- [ ] Did you slow down on the ghost flag and the AI moment?
- [ ] Is the terminal text readable in the recording, and did the scene switches feel smooth?
- [ ] Did you say the three bold lines word for word?

When all five are ticked, record with [`DEMO.md`](DEMO.md).
