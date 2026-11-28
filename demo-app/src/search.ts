import { getFlags } from './flags.js';

export async function searchConfig() {
  const flags = await getFlags();
  const autocomplete = flags.isFeatureEnabled('search_autocomplete');
  return { autocomplete, debounceMs: autocomplete ? 150 : 0 };
}
