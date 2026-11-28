import { getFlags } from './flags.js';

export async function theme(): Promise<'dark' | 'light'> {
  const flags = await getFlags();
  return flags.isFeatureEnabled('dark_mode') ? 'dark' : 'light';
}
