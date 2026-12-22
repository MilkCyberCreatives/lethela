export type CheckoutKey = { key: string; signature: string };

/**
 * One key per set of order details. Pressing Pay again for the same order reuses the key, so it
 * can never become two orders. Changing the cart, address, tip or contact details starts a new
 * order; otherwise the server would keep the old details (or refuse the changed total).
 */
export function checkoutKeyFor(
  current: CheckoutKey | null,
  order: unknown,
  createKey: () => string = () => crypto.randomUUID(),
): CheckoutKey {
  const signature = JSON.stringify(order);
  return current?.signature === signature ? current : { key: createKey(), signature };
}
