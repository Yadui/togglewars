import type { Config } from './config.js';

export interface Environment {
  id: number;
  name: string;
  api_key: string;
}

export interface Tag {
  id: number;
  label: string;
  is_permanent: boolean;
}

export interface EnvState {
  environment: string;
  enabled: boolean;
  value: string | number | boolean | null;
  segmentOverrides: number;
  identityOverrides: number;
  lastModified: string | null;
}

export interface MvOption {
  id: number;
  key: string | null;
  type: string;
  string_value: string | null;
  integer_value: number | null;
  boolean_value: boolean | null;
}

export interface VariantStat {
  variant: string; // "control" or the multivariate option key
  users: number;
  conversions: number;
  chanceToWin?: number;
  lift?: number;
}

export interface Experiment {
  id: number;
  name: string;
  environment: string;
  featureId: number;
  status: 'created' | 'running' | 'paused' | 'completed';
  rolloutDecision: 'control' | 'variant' | 'disable' | null;
  rolloutVariant: number | null;
  endedAt: string | null;
  metric?: string;
  /** Per-variant results for the first metric, when Flagsmith has computed them. */
  results?: VariantStat[];
}

export function optionValue(o: MvOption): string | number | boolean | null {
  return o.type === 'int' ? o.integer_value : o.type === 'bool' ? o.boolean_value : o.string_value;
}

export interface Feature {
  id: number;
  name: string;
  type: string;
  tags: number[];
  is_archived: boolean;
  created_date: string;
  last_modified_in_any_environment: string | null;
  multivariate_options: MvOption[];
  states: EnvState[];
}

/** Thin client over the Flagsmith Admin (Management) API. Works on Cloud and self-hosted. */
export class FlagsmithAdmin {
  constructor(private cfg: Config) {}

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const url = path.startsWith('http') ? path : `${this.cfg.apiUrl}${path}`;
    const res = await fetch(url, {
      method,
      headers: {
        Authorization: `Api-Key ${this.cfg.apiKey}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      throw new Error(`Flagsmith ${method} ${path} -> HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
    }
    return (res.status === 204 ? undefined : await res.json()) as T;
  }

  private async paginate<T>(path: string): Promise<T[]> {
    const out: T[] = [];
    let next: string | null = path;
    while (next) {
      const page: any = await this.request('GET', next);
      if (Array.isArray(page)) return page as T[];
      out.push(...page.results);
      next = page.next;
    }
    return out;
  }

  project(): Promise<{ id: number; name: string }> {
    return this.request('GET', `/projects/${this.cfg.projectId}/`);
  }

  environments(): Promise<Environment[]> {
    return this.paginate(`/environments/?project=${this.cfg.projectId}`);
  }

  tags(): Promise<Tag[]> {
    return this.paginate(`/projects/${this.cfg.projectId}/tags/`);
  }

  /** Every feature in the project, with its live state in each environment. */
  async features(): Promise<{ features: Feature[]; environments: Environment[] }> {
    const environments = await this.environments();
    const byId = new Map<number, Feature>();
    for (const env of environments) {
      const rows = await this.paginate<any>(
        `/projects/${this.cfg.projectId}/features/?environment=${env.id}&page_size=100`,
      );
      for (const row of rows) {
        const f: Feature =
          byId.get(row.id) ??
          ({
            id: row.id,
            name: row.name,
            type: row.type,
            tags: row.tags ?? [],
            is_archived: row.is_archived,
            created_date: row.created_date,
            last_modified_in_any_environment: row.last_modified_in_any_environment,
            multivariate_options: row.multivariate_options ?? [],
            states: [],
          } satisfies Feature);
        const s = row.environment_feature_state;
        f.states.push({
          environment: env.name,
          enabled: Boolean(s?.enabled),
          value: s?.feature_state_value ?? null,
          segmentOverrides: row.num_segment_overrides ?? 0,
          identityOverrides: row.num_identity_overrides ?? 0,
          lastModified: row.last_modified_in_current_environment,
        });
        byId.set(row.id, f);
      }
    }
    return { features: [...byId.values()], environments };
  }

  /** Experiments in every environment, with Flagsmith's computed results. */
  async experiments(environments: Environment[]): Promise<Experiment[]> {
    const out: Experiment[] = [];
    for (const env of environments) {
      let rows: any[];
      try {
        rows = await this.paginate<any>(`/environments/${env.api_key}/experiments/`);
      } catch {
        continue; // Experimentation not available on this instance/plan
      }
      for (const r of rows) {
        const e: Experiment = {
          id: r.id,
          name: r.name,
          environment: env.name,
          featureId: typeof r.feature === 'object' ? r.feature.id : r.feature,
          status: r.status,
          rolloutDecision: r.rollout_decision ?? null,
          rolloutVariant: r.rollout_variant ?? null,
          endedAt: r.ended_at ?? null,
          metric: r.metrics?.[0]?.metric_name,
        };
        try {
          const res: any = await this.request('GET', `/environments/${env.api_key}/experiments/${r.id}/results/`);
          const m = res?.results?.payload?.metrics?.[0];
          if (m) {
            e.results = Object.entries<any>(m.variants).map(([variant, v]) => ({
              variant: variant || '(unkeyed variant)',
              users: v.n,
              conversions: v.sum,
              chanceToWin: m.inference?.[variant]?.chance_to_win,
              lift: m.inference?.[variant]?.lift,
            }));
          }
        } catch {
          /* results not computed yet */
        }
        out.push(e);
      }
    }
    return out;
  }

  createFeature(name: string, defaultEnabled: boolean, initialValue?: string, description?: string) {
    return this.request<{ id: number }>('POST', `/projects/${this.cfg.projectId}/features/`, {
      name,
      default_enabled: defaultEnabled,
      initial_value: initialValue,
      description,
    });
  }

  tagFeature(featureId: number, tagIds: number[]) {
    return this.request('PATCH', `/projects/${this.cfg.projectId}/features/${featureId}/`, { tags: tagIds });
  }

  createTag(label: string, isPermanent: boolean) {
    return this.request<Tag>('POST', `/projects/${this.cfg.projectId}/tags/`, {
      label,
      color: '#3d4db6',
      is_permanent: isPermanent,
    });
  }

  createMvOption(featureId: number, key: string, value: string) {
    return this.request<{ id: number }>('POST', `/projects/${this.cfg.projectId}/features/${featureId}/mv-options/`, {
      type: 'unicode',
      key,
      string_value: value,
      default_percentage_allocation: 0,
      feature: featureId,
    });
  }

  createMetric(envKey: string, name: string, event: string) {
    return this.request<{ id: number }>('POST', `/environments/${envKey}/experiment-metrics/`, {
      name,
      description: `Identities that sent a "${event}" event`,
      aggregation: 'occurrence',
      direction: 'up',
      definition: { version: 1, event },
    });
  }

  async startExperiment(
    envKey: string,
    e: { featureId: number; name: string; hypothesis: string; metricId: number; control: string; variants: number[] },
  ) {
    const share = Math.floor((100 / (e.variants.length + 1)) * 10) / 10;
    const created = await this.request<{ id: number }>('POST', `/environments/${envKey}/experiments/`, {
      feature: e.featureId,
      name: e.name,
      hypothesis: e.hypothesis,
      metrics: [{ metric: e.metricId, expected_direction: 'increase' }],
      experiment_rollout: {
        enabled: true,
        rollout_percentage: 100,
        feature_state_value: { type: 'string', value: e.control },
        multivariate_feature_state_values: e.variants.map((id) => ({ multivariate_feature_option: id, percentage_allocation: share })),
      },
    });
    await this.request('POST', `/environments/${envKey}/experiments/${created.id}/start/`, {});
    return created;
  }

  /** Versioning-agnostic update (works on v1 and v2 environments). */
  setEnvironmentDefault(envKey: string, featureId: number, enabled: boolean) {
    const futureBase = this.cfg.apiUrl.replace(/\/api\/v1$/, '/api/__future__');
    return this.request('PATCH', `${futureBase}/environments/${envKey}/features/${featureId}/`, {
      environment_default: { enabled },
    });
  }

  unarchiveFeature(featureId: number) {
    return this.request('PATCH', `/projects/${this.cfg.projectId}/features/${featureId}/`, { is_archived: false });
  }

  metrics(envKey: string) {
    return this.paginate<{ id: number; name: string }>(`/environments/${envKey}/experiment-metrics/`);
  }

  deleteExperiment(envKey: string, id: number) {
    return this.request('DELETE', `/environments/${envKey}/experiments/${id}/`);
  }

  completeExperiment(envKey: string, id: number, decision: 'control' | 'variant' | 'disable', variantId?: number) {
    return this.request('POST', `/environments/${envKey}/experiments/${id}/complete/`, {
      rollout_decision: decision,
      ...(variantId ? { rollout_variant: variantId } : {}),
    });
  }

  /** Reversible: archived flags disappear from the dashboard list but can be restored. */
  archiveFeature(featureId: number) {
    return this.request('PATCH', `/projects/${this.cfg.projectId}/features/${featureId}/`, { is_archived: true });
  }

  deleteFeature(featureId: number) {
    return this.request('DELETE', `/projects/${this.cfg.projectId}/features/${featureId}/`);
  }
}
