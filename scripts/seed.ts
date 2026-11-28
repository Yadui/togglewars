/**
 * Seeds the demo project with the flags acme-shop uses, in the states that exercise every triage bucket.
 * Idempotent: existing flags are left alone.
 */
import { loadConfig } from '../src/config.js';
import { FlagsmithAdmin } from '../src/flagsmith.js';

const SEED: { name: string; on: boolean; value?: string; prodOff?: boolean; permanent?: boolean; note: string }[] = [
  { name: 'new_checkout_flow', on: true, note: 'Rolled out to everyone months ago -> ship & remove' },
  { name: 'free_shipping_threshold', on: true, value: '50', note: 'Same value everywhere -> inline the constant' },
  { name: 'holiday_banner_2025', on: false, note: 'Campaign ended -> remove dead branch' },
  { name: 'legacy_pdf_invoices', on: false, note: 'Old renderer, off everywhere -> remove dead branch' },
  { name: 'dark_mode', on: true, prodOff: true, note: 'On in dev, off in prod -> rollout in progress, keep' },
  { name: 'maintenance_mode', on: false, permanent: true, note: 'Kill switch, tagged permanent -> keep' },
  { name: 'search_autocomplete', on: true, note: 'On everywhere, but stored in a variable -> needs a human' },
  { name: 'paypal_express', on: false, note: 'Exists in Flagsmith, no code uses it -> orphan, archive' },
  // recs_v2 is deliberately NOT created: the code references it, Flagsmith does not have it -> ghost.
];

const api = new FlagsmithAdmin(loadConfig());
const { features, environments } = await api.features();
const existing = new Map(features.map((f) => [f.name, f.id]));
let tags = await api.tags();
const permanent = tags.find((t) => t.is_permanent) ?? (await api.createTag('permanent', true));
const prod = environments.find((e) => /prod/i.test(e.name));

for (const s of SEED) {
  if (existing.has(s.name)) {
    console.log(`= ${s.name} (exists)`);
    continue;
  }
  const { id } = await api.createFeature(s.name, s.on, s.value, s.note);
  if (s.prodOff && prod) await api.setEnvironmentDefault(prod.api_key, id, false);
  if (s.permanent) await api.tagFeature(id, [permanent.id]);
  console.log(`+ ${s.name}`);
}

// The A/B test: a multivariate flag with an Experimentation experiment running in Production.
const AB = 'checkout_button_copy';
if (existing.has(AB)) {
  console.log(`= ${AB} (exists)`);
} else if (!prod) {
  console.log(`! skipped ${AB}: no Production environment`);
} else {
  const { id } = await api.createFeature(AB, true, 'Buy now', 'A/B test: which checkout button copy converts best');
  const a = await api.createMvOption(id, 'complete_purchase', 'Complete purchase');
  const b = await api.createMvOption(id, 'pay_securely', 'Pay securely');
  const metric = await api.createMetric(prod.api_key, 'purchase', 'purchase');
  await api.startExperiment(prod.api_key, {
    featureId: id,
    name: 'Checkout button copy',
    hypothesis: "Clearer copy ('Complete purchase') increases checkout completion vs 'Buy now'.",
    metricId: metric.id,
    control: 'Buy now',
    variants: [a.id, b.id],
  });
  console.log(`+ ${AB} + experiment running in ${prod.name}. Send traffic: (cd demo-app && npm run simulate)`);
}
