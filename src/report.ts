import type { Bucket, Verdict } from './triage.js';
import { blue, bold, cyan, dim, green, magenta, red, yellow } from './ui.js';

export const LABEL: Record<Bucket, string> = {
  'ship-winner': 'SHIP WINNER',
  'ship-and-remove': 'SHIP & REMOVE',
  'remove-dead-branch': 'REMOVE DEAD CODE',
  ghost: 'GHOST',
  orphan: 'ORPHAN',
  keep: 'KEEP',
};
const COLOR: Record<Bucket, (s: string) => string> = {
  'ship-winner': cyan,
  'ship-and-remove': green,
  'remove-dead-branch': red,
  ghost: magenta,
  orphan: yellow,
  keep: blue,
};
const ACTION: Record<Bucket, string> = {
  'ship-winner': 'Hard-code the winning variant, delete the losers, open a PR, archive after merge',
  'ship-and-remove': 'Hard-code the ON path, open a PR, archive the flag after merge',
  'remove-dead-branch': 'Delete the guarded code, open a PR, archive the flag after merge',
  ghost: 'Bug risk: create the flag in Flagsmith or delete the code',
  orphan: 'Archive in Flagsmith (no code change needed)',
  keep: 'Nothing to do',
};

export function summary(verdicts: Verdict[]): string {
  const n = (b: Bucket) => verdicts.filter((v) => v.bucket === b).length;
  const actionable = verdicts.length - n('keep');
  return `${verdicts.length} flags scanned · ${actionable} need action · ${n('ship-winner') + n('ship-and-remove') + n('remove-dead-branch')} removable by PR · ${n('ghost')} ghost · ${n('orphan')} orphan`;
}

export function printReport(verdicts: Verdict[]): void {
  console.log(`\n${bold('deadflag triage')}  ${dim(summary(verdicts))}\n`);
  for (const v of verdicts) {
    console.log(`${COLOR[v.bucket](LABEL[v.bucket].padEnd(17))} ${bold(v.flag)}`);
    console.log(`${' '.repeat(18)}${v.reason}`);
    for (const e of v.evidence) console.log(`${' '.repeat(18)}${dim('· ' + e)}`);
    if (v.bucket !== 'keep') console.log(`${' '.repeat(18)}${dim('→ ' + ACTION[v.bucket])}`);
    console.log();
  }
}

export function markdownReport(verdicts: Verdict[], projectName: string): string {
  const rows = verdicts.map(
    (v) =>
      `| \`${v.flag}\` | **${LABEL[v.bucket]}** | ${v.reason} | ${v.evidence.join('<br>')} | ${ACTION[v.bucket]} |`,
  );
  return [
    `# deadflag report: ${projectName}`,
    '',
    `_${summary(verdicts)} · generated ${new Date().toISOString()}_`,
    '',
    '| Flag | Verdict | Why | Evidence | Next step |',
    '|---|---|---|---|---|',
    ...rows,
    '',
    'Run `deadflag clean` in a terminal to review each change. Nothing is modified without approval.',
  ].join('\n');
}
