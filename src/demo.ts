import { readFileSync } from 'node:fs';
import type { Environment, Experiment, Feature, Tag } from './flagsmith.js';
import { dim } from './ui.js';

/** Everything the CLI needs from Flagsmith. FlagsmithAdmin (live) and DemoSource (offline) both provide it. */
export interface Source {
  project(): Promise<{ id: number; name: string }>;
  tags(): Promise<Tag[]>;
  features(): Promise<{ features: Feature[]; environments: Environment[] }>;
  experiments(environments: Environment[]): Promise<Experiment[]>;
  archiveFeature(featureId: number): Promise<unknown>;
  deleteFeature(featureId: number): Promise<unknown>;
}

interface Snapshot {
  project: { id: number; name: string };
  environments: Environment[];
  tags: Tag[];
  features: Feature[];
  experiments: Experiment[];
}

/** Offline mode: a JSON snapshot of a Flagsmith project. Reads work; writes to Flagsmith are only described. */
export class DemoSource implements Source {
  private data: Snapshot;
  constructor(file: string) {
    this.data = JSON.parse(readFileSync(file, 'utf8'));
    console.log(dim(`(demo mode: Flagsmith data from ${file}, no account needed; nothing is written to Flagsmith)`));
  }
  async project() { return this.data.project; }
  async tags() { return this.data.tags; }
  async features() { return { features: this.data.features, environments: this.data.environments }; }
  async experiments(_environments?: Environment[]) { return this.data.experiments; }
  private name(id: number) { return this.data.features.find((f) => f.id === id)?.name ?? String(id); }
  async archiveFeature(id: number) { console.log(dim(`   (demo mode: would archive ${this.name(id)} in Flagsmith)`)); }
  async deleteFeature(id: number) { console.log(dim(`   (demo mode: would delete ${this.name(id)} in Flagsmith)`)); }
}
