import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { plan } from '../src/rewrite.js';
import { scanRepo } from '../src/scan.js';
import type { Verdict } from '../src/triage.js';

/** Write `files` into a fresh repo dir, then plan the removal of `flag` as if it served `enabled`/`value`. */
function run(files: Record<string, string>, flag: string, enabled: boolean, value: Verdict['value'] = null) {
  const root = mkdtempSync(join(tmpdir(), 'deadflag-'));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(root, name), text);
  const refs = scanRepo(root).sdkRefs.filter((r) => r.flag === flag);
  const p = plan(root, { flag, bucket: 'ship-and-remove', reason: '', evidence: [], refs, enabled, value });
  return { manual: p.manual, out: (name: string) => p.changes.get(name)?.[1] };
}

test('ON flag: if/else collapses to the then-branch and the lookup + import go away', () => {
  const r = run(
    {
      'a.ts': `import { getFlags } from './flags';
export async function f() {
  const flags = await getFlags();
  if (flags.isFeatureEnabled('x')) {
    return 'new';
  } else {
    return 'old';
  }
}
`,
    },
    'x',
    true,
  );
  assert.deepEqual(r.manual, []);
  assert.equal(r.out('a.ts'), `export async function f() {\n  return 'new';\n}\n`);
});

test('OFF flag: if without else is deleted', () => {
  const r = run({ 'a.ts': `declare const flags: any;\nconst out = [1];\nif (flags.hasFeature('x')) {\n  out.push(2);\n}\nexport { out };\n` }, 'x', false);
  assert.equal(r.out('a.ts'), `declare const flags: any;\nconst out = [1];\nexport { out };\n`);
});

test('negated condition picks the else branch for an ON flag', () => {
  const r = run({ 'a.ts': `declare const flags: any;\nexport function f() {\n  if (!flags.isFeatureEnabled('x')) {\n    return 1;\n  }\n  return 2;\n}\n` }, 'x', true);
  assert.equal(r.out('a.ts'), `declare const flags: any;\nexport function f() {\n  return 2;\n}\n`);
});

test('ternary takes the matching side', () => {
  const r = run({ 'a.ts': `declare const flags: any;\nexport const s = flags.isFeatureEnabled('x') ? 'on' : 'off';\n` }, 'x', false);
  assert.equal(r.out('a.ts'), `declare const flags: any;\nexport const s = 'off';\n`);
});

test('else-if chain: an OFF flag hands its place to the next if', () => {
  const r = run(
    { 'a.ts': `declare const flags: any; declare const y: boolean;\nexport function f() {\n  if (flags.isFeatureEnabled('x')) {\n    return 1;\n  } else if (y) {\n    return 2;\n  }\n  return 3;\n}\n` },
    'x',
    false,
  );
  assert.match(r.out('a.ts')!, /^ {2}if \(y\) \{\n {4}return 2;\n {2}\}\n {2}return 3;/m);
});

test('value flag is inlined; numeric strings become numbers', () => {
  const r = run({ 'a.ts': `declare const flags: any;\nexport const n = Number(flags.getFeatureValue('limit'));\n` }, 'limit', true, '50');
  assert.equal(r.out('a.ts'), `declare const flags: any;\nexport const n = Number(50);\n`);
});

test('experiment flag .value becomes the winning variant', () => {
  const r = run(
    { 'a.ts': `declare const flagsmith: any;\nexport async function f(u: string) {\n  return String((await flagsmith.getExperimentFlag('copy', u)).value);\n}\n` },
    'copy',
    true,
    'Complete purchase',
  );
  assert.match(r.out('a.ts')!, /return String\("Complete purchase"\);/);
});

test('flag stored in a variable is refused, and nothing changes', () => {
  const r = run({ 'a.ts': `declare const flags: any;\nexport const on = flags.isFeatureEnabled('x');\n` }, 'x', true);
  assert.equal(r.manual.length, 1);
  assert.match(r.manual[0], /a\.ts:2: used as a value/);
  assert.equal(r.out('a.ts'), undefined);
});

test('all-or-nothing: one unsafe call site blocks the safe ones in other files', () => {
  const r = run(
    {
      'safe.ts': `declare const flags: any;\nexport const s = flags.isFeatureEnabled('x') ? 1 : 2;\n`,
      'unsafe.ts': `declare const flags: any;\nexport const on = flags.isFeatureEnabled('x');\n`,
    },
    'x',
    true,
  );
  assert.equal(r.manual.length, 1);
  assert.equal(r.out('safe.ts'), undefined);
});
