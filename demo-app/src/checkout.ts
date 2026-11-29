import { flagsmith, getFlags } from './flags.js';

export interface Cart {
  items: { sku: string; price: number; qty: number }[];
}

function subtotal(cart: Cart): number {
  return cart.items.reduce((sum, i) => sum + i.price * i.qty, 0);
}

/** Called when the user presses the checkout button. */
export async function checkout(cart: Cart, userId: string) {
  flagsmith.trackEvent('purchase', { identifier: userId }); // conversion event for the experiment metric
  const flags = await getFlags();
  const total = subtotal(cart);
  const freeShippingOver = Number(flags.getFeatureValue('free_shipping_threshold'));
  const shipping = total >= freeShippingOver ? 0 : 4.99;
  // One-page checkout: address, payment and review on a single step.
  return { steps: ['details', 'confirm'], total: total + shipping, shipping };
}
