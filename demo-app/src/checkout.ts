import { getFlags } from './flags.js';

export interface Cart {
  items: { sku: string; price: number; qty: number }[];
}

function subtotal(cart: Cart): number {
  return cart.items.reduce((sum, i) => sum + i.price * i.qty, 0);
}

export async function checkout(cart: Cart) {
  const flags = await getFlags();
  const total = subtotal(cart);
  const freeShippingOver = Number(flags.getFeatureValue('free_shipping_threshold'));
  const shipping = total >= freeShippingOver ? 0 : 4.99;

  if (flags.isFeatureEnabled('new_checkout_flow')) {
    // One-page checkout: address, payment and review on a single step.
    return { steps: ['details', 'confirm'], total: total + shipping, shipping };
  } else {
    // Legacy four-step checkout.
    return { steps: ['cart', 'address', 'payment', 'review'], total: total + shipping, shipping };
  }
}
