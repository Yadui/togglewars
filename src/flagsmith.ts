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

export interface Feature {
  id: number;
  name: string;
  type: string;
  tags: number[];
  is_archived: boolean;
  created_date: string;
  last_modified_in_any_environment: string | null;
  multivariate_options: unknown[];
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

  /** Versioning-agnostic update (works on v1 and v2 environments). */
  setEnvironmentDefault(envKey: string, featureId: number, enabled: boolean) {
    const futureBase = this.cfg.apiUrl.replace(/\/api\/v1$/, '/api/__future__');
    return this.request('PATCH', `${futureBase}/environments/${envKey}/features/${featureId}/`, {
      environment_default: { enabled },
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
