/**
 * Puts the demo back to its starting state so you can rehearse again:
 * restores archived demo flags, and replaces a finished checkout experiment with a fresh running one.
 * Afterwards, re-send traffic: (cd demo-app && npm run simulate)
 */
import { loadConfig } from '../src/config.js';
import { FlagsmithAdmin } from '../src/flagsmith.js';

const DEMO_FLAGS = [
  'new_checkout_flow', 'free_shipping_threshold', 'holiday_banner_2025', 'legacy_pdf_invoices',
  'dark_mode', 'maintenance_mode', 'search_autocomplete', 'paypal_express', 'checkout_button_copy',
];
const api = new FlagsmithAdmin(loadConfig());
const { features, environments } = await api.features();

for (const f of features.filter((f) => f.is_archived && DEMO_FLAGS.includes(f.name))) {
  await api.unarchiveFeature(f.id);
  console.log(`↺ restored ${f.name}`);
}

const prod = environments.find((e) => /prod/i.test(e.name));
const ab = features.find((f) => f.name === 'checkout_button_copy');
if (prod && ab) {
  const latest = (await api.experiments([prod])).filter((e) => e.featureId === ab.id).sort((a, b) => b.id - a.id)[0];
  if (latest?.status === 'completed') {
    await api.deleteExperiment(prod.api_key, latest.id);
    const metric = (await api.metrics(prod.api_key)).find((m) => m.name === 'purchase');
    if (!metric) throw new Error('metric "purchase" not found; run npm run seed in a fresh project instead');
    await api.startExperiment(prod.api_key, {
      featureId: ab.id,
      name: 'Checkout button copy',
      hypothesis: "Clearer copy ('Complete purchase') increases checkout completion vs 'Buy now'.",
      metricId: metric.id,
      control: 'Buy now',
      variants: ab.multivariate_options.map((o) => o.id),
    });
    console.log('↺ new checkout experiment running. Now: (cd demo-app && npm run simulate)');
  } else console.log(`= checkout experiment is ${latest?.status ?? 'missing'}; left alone`);
}
console.log('Demo flags reset. Local code: git switch main && git branch -D $(git branch --list "deadflag/*")');
