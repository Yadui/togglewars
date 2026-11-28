import type { Feature, Tag } from './flagsmith.js';
import type { ScanResult, SdkRef } from './scan.js';

export type Bucket =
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
}

const DAY = 86_400_000;

function age(iso: string | null | undefined, now: number): string {
  if (!iso) return 'never changed';
  const days = Math.floor((now - Date.parse(iso)) / DAY);
  return days === 0 ? 'changed today' : `unchanged for ${days} day${days === 1 ? '' : 's'}`;
}

export function triage(features: Feature[], tags: Tag[], scan: ScanResult, staleDays: number, now = Date.now()): Verdict[] {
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
      verdicts.push({ ...base, bucket: 'keep', reason: 'Multivariate: check the experiment result before removing', evidence });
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

  const order: Bucket[] = ['ship-and-remove', 'remove-dead-branch', 'ghost', 'orphan', 'keep'];
  return verdicts.sort((a, b) => order.indexOf(a.bucket) - order.indexOf(b.bucket) || a.flag.localeCompare(b.flag));
}
