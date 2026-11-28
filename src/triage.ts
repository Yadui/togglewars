import { optionValue, type Experiment, type Feature, type Tag } from './flagsmith.js';
import type { ScanResult, SdkRef } from './scan.js';

export type Bucket =
  | 'ship-winner' // experiment ended and a human picked the winner in Flagsmith: hard-code it
  | 'ship-and-remove' // on everywhere, same value: keep the "on" code path, delete the flag
  | 'remove-dead-branch' // off everywhere: delete the code it guards, delete the flag
  | 'orphan' // in Flagsmith, nothing in the code mentions it: archive
  | 'ghost' // in the code, not in Flagsmith (or archived): always evaluates to off, likely a bug
  | 'keep'; // permanent, targeted, mid-rollout, or changed recently

export interface Verdict {
  flag: string;
  bucket: Bucket;
  reason: string;
  evidence: string[];
  feature?: Feature;
  refs: SdkRef[];
  /** For ship/remove: the constant every environment serves today. */
  enabled?: boolean;
  value?: string | number | boolean | null;
  /** For ship-winner: which variant was chosen, e.g. "complete_purchase". */
  winner?: string;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

export function experimentSummary(e: Experiment): string {
  const head = `Experiment "${e.name}" (${e.environment}, ${e.status}${e.metric ? `, metric ${e.metric}` : ''})`;
  if (!e.results?.length) return `${head}: no results computed yet`;
  const parts = [...e.results]
    .sort((a, b) => (b.chanceToWin ?? -1) - (a.chanceToWin ?? -1))
    .map((r) =>
      r.chanceToWin === undefined
        ? `${r.variant} ${r.users} users`
        : `${r.variant} ${pct(r.chanceToWin)} chance to win, ${r.lift! >= 0 ? '+' : ''}${pct(r.lift!)} lift, ${r.users} users`,
    );
  return `${head}: ${parts.join(' · ')}`;
}

function leader(e: Experiment) {
  return e.results?.filter((r) => r.chanceToWin !== undefined).sort((a, b) => b.chanceToWin! - a.chanceToWin!)[0];
}

const DAY = 86_400_000;

function age(iso: string | null | undefined, now: number): string {
  if (!iso) return 'never changed';
  const days = Math.floor((now - Date.parse(iso)) / DAY);
  return days === 0 ? 'changed today' : `unchanged for ${days} day${days === 1 ? '' : 's'}`;
}

export function triage(
  features: Feature[],
  tags: Tag[],
  scan: ScanResult,
  staleDays: number,
  experiments: Experiment[] = [],
  now = Date.now(),
): Verdict[] {
  const permanentTags = new Set(tags.filter((t) => t.is_permanent).map((t) => t.id));
  const live = features.filter((f) => !f.is_archived);
  const known = new Set(live.map((f) => f.name));
  const verdicts: Verdict[] = [];

  for (const f of live) {
    const refs = scan.sdkRefs.filter((r) => r.flag === f.name);
    const mentions = scan.textHits(f.name);
    const states = f.states.map((s) => `${s.environment}: ${s.enabled ? 'ON' : 'OFF'}${s.value !== null ? ` (value ${JSON.stringify(s.value)})` : ''}`);
    const evidence = [states.join(' · '), age(f.last_modified_in_any_environment, now)];
    const base = { flag: f.name, feature: f, refs };

    if (f.tags.some((t) => permanentTags.has(t))) {
      verdicts.push({ ...base, bucket: 'keep', reason: 'Tagged permanent (kill switch / long-lived)', evidence });
      continue;
    }
    if (mentions.length === 0) {
      verdicts.push({ ...base, bucket: 'orphan', reason: 'No code in this repo mentions it', evidence: [...evidence, '0 references'] });
      continue;
    }
    evidence.push(`${refs.length} SDK call${refs.length === 1 ? '' : 's'} in ${new Set(refs.map((r) => r.file)).size} file(s)`);
    if (f.multivariate_options.length > 0) {
      const exp = experiments.filter((e) => e.featureId === f.id).sort((a, b) => b.id - a.id)[0];
      if (!exp) {
        verdicts.push({ ...base, bucket: 'keep', reason: 'Multivariate with no experiment: nothing says which variant won', evidence });
        continue;
      }
      evidence.push(experimentSummary(exp));
      if (exp.status !== 'completed') {
        const top = leader(exp);
        const hint = top ? `; ${top.variant} leads (${pct(top.chanceToWin!)} chance to win). End it in Flagsmith to ship` : '';
        verdicts.push({ ...base, bucket: 'keep', reason: `Experiment still ${exp.status}${hint}`, evidence });
        continue;
      }
      if (exp.rolloutDecision === 'disable') {
        verdicts.push({ ...base, bucket: 'remove-dead-branch', reason: 'Experiment ended; the team chose to disable the feature', evidence, enabled: false, value: null });
        continue;
      }
      if (exp.rolloutDecision === 'control') {
        const control = f.states.find((s) => s.environment === exp.environment)?.value ?? f.states[0]?.value ?? null;
        verdicts.push({ ...base, bucket: 'ship-winner', reason: 'Experiment ended; the team kept control', evidence, enabled: true, value: control, winner: 'control' });
        continue;
      }
      const option = f.multivariate_options.find((o) => o.id === exp.rolloutVariant);
      if (exp.rolloutDecision !== 'variant' || !option) {
        verdicts.push({ ...base, bucket: 'keep', reason: 'Experiment ended without a rollout decision in Flagsmith', evidence });
        continue;
      }
      const winner = option.key ?? String(optionValue(option));
      verdicts.push({
        ...base,
        bucket: 'ship-winner',
        reason: `Experiment ended; the team rolled out ${winner} in Flagsmith`,
        evidence,
        enabled: true,
        value: optionValue(option),
        winner,
      });
      continue;
    }
    if (f.states.some((s) => s.segmentOverrides > 0 || (s.identityOverrides ?? 0) > 0)) {
      verdicts.push({ ...base, bucket: 'keep', reason: 'Has segment or identity overrides (targeted rollout)', evidence });
      continue;
    }
    const enabled = new Set(f.states.map((s) => s.enabled));
    const values = new Set(f.states.map((s) => JSON.stringify(s.value)));
    if (enabled.size > 1 || values.size > 1) {
      verdicts.push({ ...base, bucket: 'keep', reason: 'Differs between environments (rollout in progress)', evidence });
      continue;
    }
    const last = f.last_modified_in_any_environment ?? f.created_date;
    if (now - Date.parse(last) < staleDays * DAY) {
      verdicts.push({ ...base, bucket: 'keep', reason: `Changed within the last ${staleDays} days`, evidence });
      continue;
    }
    const on = [...enabled][0];
    verdicts.push({
      ...base,
      bucket: on ? 'ship-and-remove' : 'remove-dead-branch',
      reason: on ? 'ON with the same value in every environment' : 'OFF in every environment',
      evidence,
      enabled: on,
      value: f.states[0]?.value ?? null,
    });
  }

  const ghosts = new Map<string, SdkRef[]>();
  for (const r of scan.sdkRefs) if (!known.has(r.flag)) ghosts.set(r.flag, [...(ghosts.get(r.flag) ?? []), r]);
  for (const [flag, refs] of ghosts) {
    const archived = features.some((f) => f.name === flag && f.is_archived);
    verdicts.push({
      flag,
      bucket: 'ghost',
      reason: archived
        ? 'Archived in Flagsmith but still evaluated in code'
        : 'Evaluated in code but does not exist in Flagsmith: always OFF, silently',
      evidence: refs.map((r) => `${r.file}:${r.line}`),
      refs,
    });
  }

  const order: Bucket[] = ['ship-winner', 'ship-and-remove', 'remove-dead-branch', 'ghost', 'orphan', 'keep'];
  return verdicts.sort((a, b) => order.indexOf(a.bucket) - order.indexOf(b.bucket) || a.flag.localeCompare(b.flag));
}
