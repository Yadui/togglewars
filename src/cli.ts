#!/usr/bin/env node
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { aiPlan, loadAi, type Ai } from './ai.js';
import { DemoSource, type Source } from './demo.js';
import { fail, loadConfig } from './config.js';
import { FlagsmithAdmin } from './flagsmith.js';
import { git, gitRoot, isClean, openPr, typecheck } from './git.js';
import { LABEL, markdownReport, printReport } from './report.js';
import { plan } from './rewrite.js';
import { scanRepo } from './scan.js';
import { triage, type Verdict } from './triage.js';
import { approve, bold, cyan, dim, green, magenta, printDiff, red, yellow } from './ui.js';

const HELP = `deadflag: Flagsmith finds dead flags, deadflag removes them.

Usage:
  deadflag triage [--demo <snapshot.json>] [--repo <dir>] [--stale-days 30] [--out report.md] [--json]
  deadflag clean  [--repo <dir>] [--stale-days 30] [--pr] [--base <branch>] [--ai]
  deadflag retire <flag> [--repo <dir>] [--delete]

--demo examples/demo-flags.json: offline, no Flagsmith account needed (a snapshot of the real demo project)
Env: FLAGSMITH_API_KEY (Organisation API key), FLAGSMITH_PROJECT_ID, FLAGSMITH_API_URL (self-hosted only)
--ai (one of): ANTHROPIC_API_KEY | ANTHROPIC_FOUNDRY_API_KEY + ANTHROPIC_FOUNDRY_RESOURCE | OPENAI_API_KEY (+ OPENAI_BASE_URL)
      DEADFLAG_AI_MODEL: model or deployment name (Claude default: claude-sonnet-5-5)`;

// `deadflag triage | head` closes the pipe early; that's not an error.
process.stdout.on('error', (e: NodeJS.ErrnoException) => process.exit(e.code === 'EPIPE' ? 0 : 1));

const { positionals, values: opts } = parseArgs({
  allowPositionals: true,
  options: {
    repo: { type: 'string', default: '.' },
    'stale-days': { type: 'string', default: '30' },
    out: { type: 'string' },
    json: { type: 'boolean', default: false },
    pr: { type: 'boolean', default: false },
    ai: { type: 'boolean', default: false },
    demo: { type: 'string' },
    base: { type: 'string' },
    delete: { type: 'boolean', default: false },
    help: { type: 'boolean', short: 'h', default: false },
  },
});

const [command, flagArg] = positionals;
if (opts.help || !command) {
  console.log(HELP);
  process.exit(0);
}

const root = resolve(opts.repo!);
const api: Source = opts.demo ? new DemoSource(resolve(opts.demo)) : new FlagsmithAdmin(loadConfig());

async function analyze() {
  const [{ features, environments }, tags, project] = await Promise.all([api.features(), api.tags(), api.project()]);
  const experiments = await api.experiments(environments);
  const scan = scanRepo(root);
  const verdicts = triage(features, tags, scan, Number(opts['stale-days']), experiments);
  return { verdicts, features, project, scan };
}

async function cmdTriage() {
  const { verdicts, project } = await analyze();
  if (opts.json) {
    console.log(JSON.stringify(verdicts.map(({ feature, ...v }) => v), null, 2));
    return;
  }
  printReport(verdicts);
  if (opts.out) {
    writeFileSync(opts.out, markdownReport(verdicts, project.name) + '\n');
    console.log(dim(`Markdown report written to ${opts.out}`));
  }
}

async function cmdClean() {
  const { verdicts } = await analyze();
  printReport(verdicts);
  const repo = gitRoot(root) ?? fail(`${root} is not inside a git repository`);
  if (!isClean(repo)) fail('working tree has uncommitted changes. Commit or stash them first.');
  const base = opts.base ?? git(repo, 'rev-parse', '--abbrev-ref', 'HEAD');
  const removable = verdicts.filter((v) => ['ship-winner', 'ship-and-remove', 'remove-dead-branch'].includes(v.bucket));
  const done: { flag: string; branch: string; pr?: string }[] = [];
  let ai: Ai | undefined;
  if (opts.ai) {
    const loaded = loadAi();
    if ('error' in loaded) fail(loaded.error);
    ai = loaded;
    console.log(dim(`\nAI fallback on (${ai.label}): it only proposes for call sites the codemod refuses. Every change still needs the typecheck and your yes.`));
  }

  for (const [i, v] of removable.entries()) {
    console.log(bold(`\n━━ [${i + 1}/${removable.length}] ${v.flag}: ${LABEL[v.bucket]}`));
    console.log(`   ${v.reason}. ${dim(v.evidence.join(' · '))}`);
    let p = plan(root, v);
    let aiReasons: string[] | undefined;
    if (p.manual.length) {
      console.log(yellow('   Needs a human: the codemod will not guess here:'));
      for (const m of p.manual) console.log(yellow(`     ${m}`));
      if (!ai) {
        console.log(dim('   (run with --ai to let Claude propose a rewrite for review)'));
        continue;
      }
      console.log(cyan(`   Asking ${ai.label} for a proposal...`));
      const proposed = await aiPlan(root, v, p.manual, ai);
      if (proposed.manual.length) {
        for (const m of proposed.manual) console.log(yellow(`     ${m}`));
        continue;
      }
      p = proposed;
      aiReasons = proposed.aiReasons;
      console.log(magenta(`   AI-PROPOSED by ${ai.label}. The flag is gone from the result; review the diff carefully.`));
      for (const r of aiReasons) console.log(dim(`     ${r}`));
    }
    for (const [file, [before, after]] of p.changes) printDiff(file, before, after);
    const ask = aiReasons ? `Accept the AI rewrite and create a cleanup branch${opts.pr ? ' + PR' : ''} for` : `Create a cleanup branch${opts.pr ? ' + PR' : ''} for`;
    if (!(await approve(`${ask} ${bold(v.flag)}?`))) continue;

    const branch = `deadflag/remove-${v.flag}`;
    if (git(repo, 'branch', '--list', branch)) {
      console.log(yellow(`   ${branch} already exists from an earlier run: skipping. Delete it to redo: git branch -D ${branch}`));
      continue;
    }
    git(repo, 'switch', '-c', branch, base);
    for (const [file, [, after]] of p.changes) writeFileSync(join(root, file), after);
    const errors = [...p.changes.keys()].map((f) => typecheck(root, f)).find((e) => typeof e === 'string');
    if (errors) {
      console.log(red('   Typecheck failed after the rewrite: rolling back, nothing committed.'));
      console.log(dim(errors.split('\n').slice(0, 8).join('\n')));
      git(repo, 'checkout', '--', '.');
      git(repo, 'switch', base);
      git(repo, 'branch', '-D', branch);
      continue;
    }
    console.log(green('   ✓ typecheck passed'));
    git(repo, 'add', ...[...p.changes.keys()].map((f) => join(root, f)));
    const title = v.bucket === 'ship-winner' ? `Ship experiment winner \`${v.winner}\` and remove \`${v.flag}\`` : `Remove dead feature flag \`${v.flag}\``;
    const body = [
      `**deadflag verdict:** ${LABEL[v.bucket]}: ${v.reason}.`,
      '',
      '**Evidence from Flagsmith**',
      ...v.evidence.map((e) => `- ${e}`),
      '',
      `**Change:** ${
        v.bucket === 'ship-winner'
          ? `the winning variant (\`${v.winner}\` = ${JSON.stringify(v.value)}) is hard-coded and the losing variants are gone`
          : v.bucket === 'ship-and-remove'
            ? 'the ON path is now unconditional'
            : 'the code behind the flag is deleted'
      }; the flag is no longer evaluated.`,
      '',
      ...(aiReasons
        ? [
            `**AI-assisted:** the deterministic codemod refused this flag, so ${ai!.label} proposed the rewrite. deadflag verified the flag is no longer evaluated, the project typecheck passed, and a human approved the diff.`,
            ...aiReasons.map((r) => `- ${r}`),
            '',
          ]
        : []),
      `After this merges, retire the flag: \`deadflag retire ${v.flag}\``,
      '',
      '_Generated by deadflag. Reviewed and approved by a human before this branch was created._',
    ].join('\n');
    git(repo, 'commit', '-m', title.replaceAll('`', ''), '-m', body);
    const entry: (typeof done)[number] = { flag: v.flag, branch };
    if (opts.pr) {
      try {
        entry.pr = openPr(repo, branch, base, title, body);
        console.log(green(`   ✓ PR opened: ${entry.pr}`));
      } catch (e) {
        console.log(yellow(`   Branch committed, PR not opened: ${(e as Error).message.split('\n').slice(-2).join(' ')}`));
        console.log(dim(`   Fix git/gh auth, then: git push -u origin ${branch} && gh pr create --fill --head ${branch}`));
      }
    } else console.log(green(`   ✓ committed on ${branch}`));
    git(repo, 'switch', base);
    done.push(entry);
  }

  for (const v of verdicts.filter((v) => v.bucket === 'orphan')) {
    console.log(bold(`\n━━ ${v.flag}: ORPHAN`) + dim(`  ${v.evidence.join(' · ')}`));
    if (await approve(`Nothing in the code uses ${bold(v.flag)}. Archive it in Flagsmith?`)) {
      await api.archiveFeature(v.feature!.id);
      console.log(green('   ✓ archived (reversible from the Flagsmith dashboard)'));
    }
  }
  for (const v of verdicts.filter((v) => v.bucket === 'ghost')) {
    console.log(bold(`\n━━ ${v.flag}: GHOST`));
    console.log(`   ${v.reason}. Called at ${v.evidence.join(', ')}`);
    console.log(dim('   Decide: create the flag in Flagsmith, or delete this code. deadflag will not guess.'));
  }

  console.log(bold(`\n${done.length} cleanup branch${done.length === 1 ? '' : 'es'} created.`));
  for (const d of done) console.log(`  ${cyan(d.flag)}  ${d.pr ?? d.branch}  ${dim(`→ after merge: deadflag retire ${d.flag}`)}`);
}

async function cmdRetire(flag: string) {
  const { features, scan } = await analyze();
  const f = features.find((x) => x.name === flag && !x.is_archived) ?? fail(`no live flag named ${flag} in this project`);
  const still = scan.textHits(flag);
  if (still.length) fail(`${flag} is still referenced in ${still.join(', ')}. Merge the cleanup PR (and pull) first.`);
  console.log(`${bold(flag)}: no references left in ${root}.`);
  const verb = opts.delete ? 'Permanently DELETE' : 'Archive';
  if (!(await approve(`${verb} ${bold(flag)} in Flagsmith?`))) return;
  if (opts.delete) await api.deleteFeature(f.id);
  else await api.archiveFeature(f.id);
  console.log(green(`✓ ${flag} ${opts.delete ? 'deleted' : 'archived'}. Dead flag retired.`));
}

try {
  if (command === 'triage') await cmdTriage();
  else if (command === 'clean') await cmdClean();
  else if (command === 'retire') await cmdRetire(flagArg ?? fail('usage: deadflag retire <flag>'));
  else fail(`unknown command "${command}"\n\n${HELP}`);
} catch (e) {
  fail((e as Error).message);
}
