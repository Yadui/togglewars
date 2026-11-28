import { getFlags } from './flags.js';

export async function recommendations(sku: string): Promise<string[]> {
  const flags = await getFlags();
  if (flags.isFeatureEnabled('recs_v2')) {
    return [`${sku}-bundle`, `${sku}-accessory`, `${sku}-refill`];
  }
  return [`${sku}-accessory`];
}
