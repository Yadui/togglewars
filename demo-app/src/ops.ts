import { getFlags } from './flags.js';

/** Kill switch: flip on in Flagsmith to take the shop offline without a deploy. */
export async function inMaintenance(): Promise<boolean> {
  const flags = await getFlags();
  return flags.isFeatureEnabled('maintenance_mode');
}
