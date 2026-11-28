import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { EnvState, Experiment, Feature, Tag } from '../src/flagsmith.js';
import type { ScanResult } from '../src/scan.js';
import { triage } from '../src/triage.js';

const OLD = '2026-01-01T00:00:00Z';
const NOW = Date.parse('2026-11-28T00:00:00Z');

let nextId = 1;
function state(environment: string, enabled: boolean, value: EnvState['value'] = null, extra: Partial<EnvState> = {}): EnvState {
  return { environment, enabled, value, segmentOverrides: 0, identityOverrides: 0, lastModified: OLD, ...extra };
}
function feature(name: string, states: EnvState[], extra: Partial<Feature> = {}): Feature {
  return {
    id: nextId++,
    name,
    type: 'STANDARD',
    tags: [],
    is_archived: false,
    created_date: OLD,
    last_modified_in_any_environment: OLD,
    multivariate_options: [],
    states,
    ...extra,
  };
}
const both = (on: boolean, value: EnvState['value'] = null) => [state('Dev', on, value), state('Prod', on, value)];

/** Pretend every flag in `inCode` is called once via isFeatureEnabled. */
function scan(inCode: string[]): ScanResult {
  return {
    root: '/repo',
    sdkRefs: inCode.map((flag, i) => ({ flag, kind: 'enabled', file: `src/f${i}.ts`, line: 1 })),
    textHits: (flag) => (inCode.includes(flag) ? ['src/x.ts'] : []),
  };
}
const tags: Tag[] = [{ id: 9, label: 'permanent', is_permanent: true }];
const bucketOf = (vs: ReturnType<typeof triage>, flag: string) => vs.find((v) => v.flag === flag)?.bucket;

test('core buckets', () => {
  const fs = [
    feature('on_everywhere', both(true)),
    feature('off_everywhere', both(false)),
    feature('kill_switch', both(false), { tags: [9] }),
    feature('mid_rollout', [state('Dev', true), state('Prod', false)]),
    feature('targeted', [state('Dev', true), state('Prod', true, null, { segmentOverrides: 1 })]),
    feature('recent', both(true), { last_modified_in_any_environment: '2026-11-27T00:00:00Z' }),
    feature('orphan', both(true)),
    feature('was_archived', both(true), { is_archived: true }),
  ];
  const inCode = ['on_everywhere', 'off_everywhere', 'kill_switch', 'mid_rollout', 'targeted', 'recent', 'ghost', 'was_archived'];
  const vs = triage(fs, tags, scan(inCode), 30, [], NOW);
  assert.equal(bucketOf(vs, 'on_everywhere'), 'ship-and-remove');
  assert.equal(bucketOf(vs, 'off_everywhere'), 'remove-dead-branch');
  assert.equal(bucketOf(vs, 'kill_switch'), 'keep');
  assert.equal(bucketOf(vs, 'mid_rollout'), 'keep');
  assert.equal(bucketOf(vs, 'targeted'), 'keep');
  assert.equal(bucketOf(vs, 'recent'), 'keep');
  assert.equal(bucketOf(vs, 'orphan'), 'orphan');
  assert.equal(bucketOf(vs, 'ghost'), 'ghost');
  assert.equal(bucketOf(vs, 'was_archived'), 'ghost');
  assert.match(vs.find((v) => v.flag === 'was_archived')!.reason, /Archived/);
});

test('different values in different environments means keep', () => {
  const vs = triage([feature('limit', [state('Dev', true, 10), state('Prod', true, 50)])], [], scan(['limit']), 30, [], NOW);
  assert.equal(bucketOf(vs, 'limit'), 'keep');
});

const mv = () =>
  feature('copy', both(true, 'Buy now'), {
    multivariate_options: [
      { id: 101, key: 'complete_purchase', type: 'unicode', string_value: 'Complete purchase', integer_value: null, boolean_value: null },
    ],
  });
const exp = (f: Feature, extra: Partial<Experiment>): Experiment => ({
  id: 1,
  name: 'Copy test',
  environment: 'Prod',
  featureId: f.id,
  status: 'running',
  rolloutDecision: null,
  rolloutVariant: null,
  endedAt: null,
  results: [
    { variant: 'control', users: 300, conversions: 24 },
    { variant: 'complete_purchase', users: 300, conversions: 48, chanceToWin: 0.99, lift: 1 },
  ],
  ...extra,
});

test('running experiment is kept and names the leader', () => {
  const f = mv();
  const [v] = triage([f], [], scan(['copy']), 30, [exp(f, {})], NOW);
  assert.equal(v.bucket, 'keep');
  assert.match(v.reason, /complete_purchase leads \(99% chance to win\)/);
});

test('completed experiment with a variant decision ships that exact variant', () => {
  const f = mv();
  const [v] = triage([f], [], scan(['copy']), 30, [exp(f, { status: 'completed', rolloutDecision: 'variant', rolloutVariant: 101 })], NOW);
  assert.equal(v.bucket, 'ship-winner');
  assert.equal(v.value, 'Complete purchase');
  assert.equal(v.winner, 'complete_purchase');
});

test('completed experiment that kept control ships the control value', () => {
  const f = mv();
  const [v] = triage([f], [], scan(['copy']), 30, [exp(f, { status: 'completed', rolloutDecision: 'control' })], NOW);
  assert.equal(v.bucket, 'ship-winner');
  assert.equal(v.value, 'Buy now');
});

test('completed experiment with no decision is never guessed', () => {
  const f = mv();
  const [v] = triage([f], [], scan(['copy']), 30, [exp(f, { status: 'completed' })], NOW);
  assert.equal(v.bucket, 'keep');
});

test('multivariate flag with no experiment is kept', () => {
  const [v] = triage([mv()], [], scan(['copy']), 30, [], NOW);
  assert.equal(v.bucket, 'keep');
});
