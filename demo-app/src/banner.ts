import { getFlags } from './flags.js';

export async function homepageBanner(): Promise<string> {
  const flags = await getFlags();
  return flags.isFeatureEnabled('holiday_banner_2025')
    ? 'Holiday sale: 25% off everything until Jan 2!'
    : 'Free returns on every order.';
}
