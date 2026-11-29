import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { aiPlan, type Ai, type Proposal } from '../src/ai.js';
import { plan } from '../src/rewrite.js';
import { scanRepo } from '../src/scan.js';
import type { Verdict } from '../src/triage.js';

const SEARCH = `declare const flags: any;
export function searchConfig() {
  const autocomplete = flags.isFeatureEnabled('search_autocomplete');
  return { autocomplete, debounceMs: autocomplete ? 150 : 0 };
}
`;

/** A stand-in for Claude that returns a canned proposal, so the gates can be tested offline. */
function fakeAi(answer: (content: string) => Proposal): Ai & { calls: number } {
  const ai = { label: 'fake', calls: 0, async propose(_f: string, content: string) { ai.calls++; return answer(content); } };
  return ai;
}

function setup() {
  const root = mkdtempSync(join(tmpdir(), 'deadflag-ai-'));
  writeFileSync(join(root, 'search.ts'), SEARCH);
  const refs = scanRepo(root).sdkRefs;
  const v: Verdict = { flag: 'search_autocomplete', bucket: 'ship-and-remove', reason: '', evidence: [], refs, enabled: true, value: null };
  return { root, v, refused: plan(root, v).manual };
}

test('the codemod refuses the variable form, which is what --ai is for', () => {
  const { refused } = setup();
  assert.match(refused[0], /used as a value/);
});

test('a correct AI rewrite is accepted as a change for review', async () => {
  const { root, v, refused } = setup();
  const good = `declare const flags: any;\nexport function searchConfig() {\n  return { autocomplete: true, debounceMs: 150 };\n}\n`;
  const p = await aiPlan(root, v, refused, fakeAi(() => ({ safe: true, reason: 'inlined true', new_content: good })));
  assert.deepEqual(p.manual, []);
  assert.equal(p.changes.get('search.ts')?.[1], good);
  assert.deepEqual(p.aiReasons, ['search.ts: inlined true']);
});

test('an AI rewrite that still evaluates the flag is rejected', async () => {
  const { root, v, refused } = setup();
  const sneaky = SEARCH.replace('debounceMs: autocomplete ? 150 : 0', 'debounceMs: 150');
  const p = await aiPlan(root, v, refused, fakeAi(() => ({ safe: true, reason: 'done', new_content: sneaky })));
  assert.equal(p.changes.size, 0);
  assert.match(p.manual[0], /still evaluates the flag at line 3; rejected/);
});

test('when the AI says it is not safe, nothing changes and its reason is shown', async () => {
  const { root, v, refused } = setup();
  const p = await aiPlan(root, v, refused, fakeAi((c) => ({ safe: false, reason: 'value escapes the module', new_content: c })));
  assert.equal(p.changes.size, 0);
  assert.match(p.manual[0], /AI declined: value escapes the module/);
});

test('an unchanged file is rejected', async () => {
  const { root, v, refused } = setup();
  const p = await aiPlan(root, v, refused, fakeAi((c) => ({ safe: true, reason: 'ok', new_content: c })));
  assert.match(p.manual[0], /unchanged/);
});

test('an API failure leaves the flag for a human instead of crashing', async () => {
  const { root, v, refused } = setup();
  const failing: Ai = { label: 'fake', async propose() { throw new Error('401 invalid x-api-key\nmore'); } };
  const p = await aiPlan(root, v, refused, failing);
  assert.equal(p.changes.size, 0);
  assert.match(p.manual[0], /AI request failed: 401 invalid x-api-key$/);
});
