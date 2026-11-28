/**
 * SIMULATED TRAFFIC for the demo experiment, the approach Flagsmith's own setup prompt suggests.
 * Each fake user gets a real Flagsmith identity, is enrolled and served a variant by Flagsmith,
 * and "converts" with a probability we pick per variant. Results are only as real as these numbers.
 */
import { checkoutButtonLabel } from '../src/button.js';
import { flagsmith } from '../src/flags.js';

const USERS = Number(process.argv[2] ?? 1500);
const CONVERSION: Record<string, number> = { 'Buy now': 0.08, 'Complete purchase': 0.16, 'Pay securely': 0.1 };
const run = `sim${Date.now().toString(36)}`;
const seen: Record<string, [number, number]> = {};

for (let i = 0; i < USERS; i++) {
  const id = `${run}_user_${i}`;
  const label = await checkoutButtonLabel(id);
  const s = (seen[label] ??= [0, 0]);
  s[0]++;
  if (Math.random() < (CONVERSION[label] ?? 0)) {
    flagsmith.trackEvent('purchase', { identifier: id });
    s[1]++;
  }
  if (i % 100 === 99) console.log(`${i + 1} users…`);
}
await flagsmith.close(); // flush buffered events
for (const [label, [n, c]] of Object.entries(seen)) console.log(`${label.padEnd(18)} ${n} users, ${c} purchases (${((100 * c) / n).toFixed(1)}%)`);
