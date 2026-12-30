import { prisma } from "@/lib/db";
import { findErrandOrder, recordRefundPaid, refundCancelledErrand } from "@/lib/errand-orders";
import { ORDER_CHANGED_MESSAGE, moveOrder } from "@/lib/order-move";
import {
  notifyCustomerOfOrder,
  notifyRiderOfOrder,
  notifyStoreOfOrder,
} from "@/lib/order-notifications";
import {
  completeRefundCases,
  createRefundCase,
  hasOpenRefundCase,
  openRefundCents,
  recordOrderEvent,
} from "@/lib/order-operations";
import { isOnlinePaid } from "@/lib/payment-status";

const rand = (cents: number) => `R${(cents / 100).toFixed(2)}`;

/** A cancelled order that was paid online is owed back in full, so its refund is opened at once. */
async function openCancellationRefund(ref: string) {
  if (await findErrandOrder(ref)) return refundCancelledErrand(ref);
  const order = await prisma.order.findFirst({
    where: { OR: [{ publicId: ref }, { ozowReference: ref }] },
    select: { id: true, publicId: true, status: true, paymentStatus: true, totalCents: true },
  });
  if (!order || order.status !== "CANCELLED" || !isOnlinePaid(order.paymentStatus)) return;
  if (await hasOpenRefundCase(order.id)) return;
  await createRefundCase({
    orderId: order.id,
    publicId: order.publicId,
    amountCents: order.totalCents,
    reason: "The order was cancelled after it was paid",
    actor: "order-cancelled",
  });
}

/**
 * After a paid order is cancelled: opens the refund, and tells the store and the rider unless they
 * cancelled it themselves, so nobody keeps cooking or drives to collect it.
 */
export async function settleCancellation(
  order: { id: string; publicId: string; assignedRiderId?: string | null },
  by: "store" | "rider" | "admin",
) {
  const title = "Order cancelled";
  await Promise.allSettled([
    openCancellationRefund(order.publicId),
    by === "store"
      ? null
      : notifyStoreOfOrder(order.id, {
          title,
          body: `${order.publicId} was cancelled. Please stop preparing it.`,
        }),
    by === "rider" || !order.assignedRiderId
      ? null
      : notifyRiderOfOrder(order.id, order.assignedRiderId, {
          title,
          body: `${order.publicId} was cancelled. Please do not collect or deliver it.`,
        }),
  ]);
}

/** An admin has paid the money back, in Ozow or by bank transfer: closes the case and says so. */
export async function markRefundPaid(
  order: { id: string; publicId: string; status: string; totalCents: number },
  input: { reference: string; actor: string },
): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const errand = await findErrandOrder(order.publicId);
  if (errand) return recordRefundPaid(errand, input);
  const amountCents = await openRefundCents(order.id);
  if (amountCents <= 0) {
    return { ok: false, error: "There is no open refund on this order.", status: 409 };
  }
  // A part refund, for example for one missing item, leaves the order as it was.
  const everything = amountCents >= order.totalCents;
  if (everything && !(await moveOrder(order, { status: "REFUNDED" }))) {
    return { ok: false, error: ORDER_CHANGED_MESSAGE, status: 409 };
  }
  await completeRefundCases(order.id, input.reference);
  await recordOrderEvent({
    orderId: order.id,
    publicId: order.publicId,
    type: "REFUND_PAID",
    actor: input.actor,
    note: `${rand(amountCents)}, ${input.reference}`,
  });
  await notifyCustomerOfOrder(order.id, {
    title: "Your refund is paid",
    body: `We paid ${rand(amountCents)} back to you for ${order.publicId}. Your bank may take a few days to show it.`,
  }).catch(() => null);
  return { ok: true };
}
