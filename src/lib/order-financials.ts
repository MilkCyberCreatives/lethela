export function calculateOrderFinancials(input: {
  subtotalCents: number;
  deliveryFeeCents: number;
  riderTipCents?: number;
  platformCommissionBps?: number;
  // Fees the customer pays to Lethela on top of the items (see customerFees in pricing).
  serviceFeeCents?: number;
  smallOrderFeeCents?: number;
}) {
  const subtotalCents = Math.max(0, Math.round(input.subtotalCents));
  const deliveryFeeCents = Math.max(0, Math.round(input.deliveryFeeCents));
  const riderTipCents = Math.max(0, Math.round(input.riderTipCents || 0));
  const commissionBps = Math.min(10_000, Math.max(0, Math.round(input.platformCommissionBps || 0)));
  const commissionCents = Math.round((subtotalCents * commissionBps) / 10_000);
  const serviceFeeCents = Math.max(0, Math.round(input.serviceFeeCents || 0));
  const smallOrderFeeCents = Math.max(0, Math.round(input.smallOrderFeeCents || 0));
  // Lethela's income: any commission plus the customer fees. The store pays only the commission.
  const platformFeeCents = commissionCents + serviceFeeCents + smallOrderFeeCents;
  const vendorPayoutCents = subtotalCents - commissionCents;
  const riderPayoutCents = deliveryFeeCents + riderTipCents;
  return {
    subtotalCents,
    deliveryFeeCents,
    riderTipCents,
    commissionCents,
    serviceFeeCents,
    smallOrderFeeCents,
    platformFeeCents,
    vendorPayoutCents,
    riderPayoutCents,
    totalCents:
      subtotalCents + deliveryFeeCents + riderTipCents + serviceFeeCents + smallOrderFeeCents,
  };
}
