export function calculateOrderFinancials(input: {
  // What the customer pays for the items (customer prices, markup included).
  subtotalCents: number;
  // What the same items cost at the store's own prices. Defaults to subtotalCents.
  storeSubtotalCents?: number;
  deliveryFeeCents: number;
  riderTipCents?: number;
  platformCommissionBps?: number;
}) {
  const subtotalCents = Math.max(0, Math.round(input.subtotalCents));
  const storeSubtotalCents = Math.min(
    subtotalCents,
    Math.max(0, Math.round(input.storeSubtotalCents ?? subtotalCents)),
  );
  const deliveryFeeCents = Math.max(0, Math.round(input.deliveryFeeCents));
  const riderTipCents = Math.max(0, Math.round(input.riderTipCents || 0));
  const commissionBps = Math.min(10_000, Math.max(0, Math.round(input.platformCommissionBps || 0)));
  const commissionCents = Math.round((storeSubtotalCents * commissionBps) / 10_000);
  // Lethela's income: the markup built into item prices plus any commission.
  const markupCents = subtotalCents - storeSubtotalCents;
  const platformFeeCents = markupCents + commissionCents;
  const vendorPayoutCents = storeSubtotalCents - commissionCents;
  const riderPayoutCents = deliveryFeeCents + riderTipCents;
  return {
    subtotalCents,
    storeSubtotalCents,
    deliveryFeeCents,
    riderTipCents,
    commissionCents,
    markupCents,
    platformFeeCents,
    vendorPayoutCents,
    riderPayoutCents,
    totalCents: subtotalCents + deliveryFeeCents + riderTipCents,
  };
}
