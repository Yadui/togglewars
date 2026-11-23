# Hackathon brief

## Dates (IST)
- Webinar with the Flagsmith team: **Nov 23, 8:30 PM** (YouTube live)
- Hacking starts: **Nov 26, 8:00 AM**
- Submissions close: **Nov 29, 8:00 PM**. Late entries are not accepted

## Rules that matter
- One team (1–4), **one project, one track**
- **Main coding and design start after Nov 26 8:00 AM.** Ideas, notes, research and sketches beforehand are fine
- Flagsmith must be core. Open-source libraries and APIs are allowed. AI assistants are allowed, but you must be able to explain the code
- Submission: **public GitHub repo + README (setup steps + how Flagsmith is used) + short demo video**

## Questions for the webinar
1. Do Stale Flag Detection and Code References work on open-source self-hosted Flagsmith, or are they Enterprise-only?
2. Is there a Management API endpoint to archive or delete a feature? (It isn't in the MCP tool catalogue)
3. Does acting on finished experiments (ship the winner + remove the flag) count as strong Experimentation use for Track 02?

## Tracks
| Track | Prize | What wins |
|---|---|---|
| 01 Test Something Real | $2,000 | One well-designed A/B test: clear hypothesis, variants behind a multivariate flag, metric from **real events**, results you can explain. App size doesn't matter. |
| 02 AI Agents & Feature Flags | $1,000 | Agent/tool using Flagsmith CLI, API or MCP server. Saves real time. **Human approves changes.** Clear output. |
| 03 Build on Open Source Flagsmith | PS5 + GTA 6 | Self-hosted Flagsmith + integration / plugin / dashboard / starter template. Easy for others to reuse. |
| Bonus | AirPods | Star Flagsmith on GitHub (random draw). |

## Scorecard (every track)
1. **Use of Flagsmith** — core to the project; flags/experiments do real work
2. **Impact** — real problem, a team would actually use it
3. **Creativity** — new idea, or familiar idea taken somewhere new
4. **Demo video** — problem → what we built → where Flagsmith fits

## Experiment loop (Track 01)
1. Create a multivariate flag holding the variants
2. Pick the success metric (a real event: click, sign-up, completion)
3. Split traffic (% enrolled, % per variant)
4. Read the win probability; roll the winner out with the same flag

## SDKs with Experimentation support
JavaScript · React · Python · Java · Node.js · Go · Flutter

## Submission checklist
- [ ] Public repo with README filled in
- [ ] Flagsmith usage is visible in code, not just claimed
- [ ] Demo video (problem, build, Flagsmith role) — script it before recording
- [ ] Track 01: `docs/EXPERIMENT.md` complete with real numbers
- [ ] Star Flagsmith on GitHub
