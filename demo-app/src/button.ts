import { flagsmith } from './flags.js';

/**
 * A/B test (Flagsmith Experimentation, experiment "Checkout button copy"):
 * control "Buy now" vs "Complete purchase" vs "Pay securely". Metric: `purchase`.
 * getExperimentFlag also records the exposure for this user.
 */
export async function checkoutButtonLabel(userId: string): Promise<string> {
  return String((await flagsmith.getExperimentFlag('checkout_button_copy', userId)).value);
}
