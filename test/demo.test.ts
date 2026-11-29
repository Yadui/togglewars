import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DemoSource } from '../src/demo.js';
import { scanRepo } from '../src/scan.js';
import { triage } from '../src/triage.js';

test('the offline snapshot of the real demo project produces every verdict', async () => {
  const src = new DemoSource('examples/demo-flags.json');
  const { features, environments } = await src.features();
  const verdicts = triage(features, await src.tags(), scanRepo('demo-app'), 30, await src.experiments(environments), Date.parse('2026-11-29T00:00:00Z'));
  const bucket = (f: string) => verdicts.find((v) => v.flag === f)?.bucket;
  assert.equal(bucket('checkout_button_copy'), 'ship-winner');
  assert.equal(verdicts.find((v) => v.flag === 'checkout_button_copy')?.value, 'Complete purchase');
  assert.equal(bucket('new_checkout_flow'), 'ship-and-remove');
  assert.equal(bucket('holiday_banner_2025'), 'remove-dead-branch');
  assert.equal(bucket('recs_v2'), 'ghost');
  assert.equal(bucket('paypal_express'), 'orphan');
  assert.equal(bucket('maintenance_mode'), 'keep');
  assert.equal(bucket('dark_mode'), 'keep');
});
