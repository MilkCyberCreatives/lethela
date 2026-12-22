// An order nobody paid for within a day is an abandoned checkout, not work for a store or rider.
// It stays in the order list, but it does not count as a live order or ask for attention.
const PAYMENT_WINDOW_MS = 24 * 60 * 60 * 1000;

export function isAbandonedOrder(
  order: { status: string; paymentStatus: string; createdAt: string | Date },
  now = new Date(),
) {
  return (
    order.status === "NEW" &&
    order.paymentStatus.toUpperCase() === "PENDING" &&
    now.getTime() - new Date(order.createdAt).getTime() > PAYMENT_WINDOW_MS
  );
}

/** The same rule for a database count. */
export function abandonedOrderWhere(now = new Date()) {
  return {
    status: "NEW",
    paymentStatus: "PENDING",
    createdAt: { lt: new Date(now.getTime() - PAYMENT_WINDOW_MS) },
  };
}
