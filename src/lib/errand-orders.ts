import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import {
  ERRAND_MONEY_METHODS,
  ERRAND_STORE_SLUG,
  parseErrand,
  riderHasShoppingMoney,
  riderHoldsCents,
  settleErrand,
  shoppingList,
  type Errand,
  type ErrandMoneyMethod,
} from "@/lib/errands";
import {
  completeRefundCases,
  createRefundCase,
  hasOpenRefundCase,
  recordOrderEvent,
} from "@/lib/order-operations";
import {
  notifyAdminsOfOrder,
  notifyCustomerOfOrder,
  notifyRiderOfOrder,
} from "@/lib/order-notifications";

// Server side of "Buy for me" (see src/lib/errands.ts for the rules). A request is an ordinary
// order with an `errand` part in its saved JSON, so payment, riders, tracking and refunds are
// the same code that store orders use.

const rand = (cents: number) => `R${(cents / 100).toFixed(2)}`;

/**
 * The internal store that buy-for-me orders hang on, made on first use. It is saved as suspended
 * so that no list, approval, reminder or checkout ever treats it as a real shop.
 */
export async function errandStoreId() {
  const store = await prisma.vendor.upsert({
    where: { slug: ERRAND_STORE_SLUG },
    update: {},
    create: {
      slug: ERRAND_STORE_SLUG,
      name: "Buy for me",
      status: "SUSPENDED",
      isActive: false,
      temporaryClosed: true,
      reviewReason: "Internal: holds buy-for-me orders. Not a shop.",
    },
    select: { id: true },
  });
  return store.id;
}

const errandOrderSelect = {
  id: true,
  publicId: true,
  ozowReference: true,
  status: true,
  paymentStatus: true,
  assignedRiderId: true,
  itemsJson: true,
  totalCents: true,
} satisfies Prisma.OrderSelect;

export async function findErrandOrder(ref: string) {
  const clean = String(ref || "")
    .trim()
    .toUpperCase();
  if (!clean) return null;
  const order = await prisma.order.findFirst({
    where: { OR: [{ publicId: clean }, { ozowReference: clean }] },
    select: errandOrderSelect,
  });
  const errand = parseErrand(order?.itemsJson);
  return order && errand ? { order, errand } : null;
}

type Found = NonNullable<Awaited<ReturnType<typeof findErrandOrder>>>;
export type ErrandResult = { ok: true } | { ok: false; error: string; status: number };

const refused = (error: string, status = 409): ErrandResult => ({ ok: false, error, status });
const CHANGED = "This order has just changed. Refresh and try again.";

/** Saves a new errand state only if nobody changed the order since it was read. */
async function saveErrand(
  { order }: Found,
  errand: Errand,
  data: Prisma.OrderUpdateManyMutationInput = {},
) {
  const saved = await prisma.order.updateMany({
    where: { id: order.id, status: order.status, itemsJson: order.itemsJson },
    data: {
      ...data,
      itemsJson: JSON.stringify({ ...JSON.parse(order.itemsJson || "{}"), errand }),
    },
  });
  return saved.count === 1;
}

/** An admin has given the assigned rider the money for the shopping. */
export async function recordShoppingMoney(
  found: Found,
  input: { method: ErrandMoneyMethod; reference: string; actor: string },
): Promise<ErrandResult> {
  const { order, errand } = found;
  if (order.status !== "RIDER_ASSIGNED" || !order.assignedRiderId) {
    return refused("A rider must accept this request before you send the money.");
  }
  if (errand.money && !errand.money.returnedAt) {
    return refused("The shopping money for this request was already sent.");
  }
  const money = {
    riderId: order.assignedRiderId,
    method: input.method,
    reference: input.reference,
    amountCents: errand.budgetCents,
    sentAt: new Date().toISOString(),
    sentBy: input.actor,
  };
  if (!(await saveErrand(found, { ...errand, money }))) return refused(CHANGED);
  await recordOrderEvent({
    orderId: order.id,
    publicId: order.publicId,
    type: "SHOPPING_MONEY_SENT",
    actor: input.actor,
    note: `${rand(money.amountCents)}, ${ERRAND_MONEY_METHODS[input.method]}, ${input.reference}`,
  });
  await notifyRiderOfOrder(order.id, order.assignedRiderId, {
    title: "Shopping money is ready",
    body: `${rand(money.amountCents)} for ${order.publicId} (${ERRAND_MONEY_METHODS[input.method]}, reference ${input.reference}). Buy only what is on the list at ${errand.shopName}, and keep the till slip.`,
  }).catch(() => null);
  return { ok: true };
}

/** The rider has paid at the till: the slip and the amount decide what the customer gets back. */
export async function recordPurchase(
  found: Found,
  input: { riderId: string; spentCents: number; slipPath: string; note: string },
): Promise<ErrandResult> {
  const { order, errand } = found;
  if (order.assignedRiderId !== input.riderId) return refused("This request is not yours.", 403);
  if (order.status !== "RIDER_ASSIGNED" || errand.purchase) {
    return refused("The shopping for this request is already done.");
  }
  if (!riderHasShoppingMoney(errand, input.riderId)) {
    return refused("Wait for Lethela to send the shopping money. Never use your own money.");
  }
  if (input.spentCents > errand.budgetCents) {
    return refused(
      `The slip is more than the ${rand(errand.budgetCents)} the customer allowed. Take something back or call Lethela.`,
    );
  }
  const settled = settleErrand(errand.budgetCents, input.spentCents);
  const saved = await saveErrand(
    found,
    {
      ...errand,
      purchase: {
        ...settled,
        slipPath: input.slipPath,
        note: input.note,
        at: new Date().toISOString(),
        riderId: input.riderId,
      },
    },
    { status: "PICKED_UP", statusReason: null, platformFeeCents: settled.serviceFeeCents },
  );
  if (!saved) return refused(CHANGED);
  await recordOrderEvent({
    orderId: order.id,
    publicId: order.publicId,
    type: "SHOPPING_DONE",
    actor: `rider:${input.riderId}`,
    note: input.note || null,
    meta: settled,
  });
  if (settled.refundCents > 0) {
    await openRefund(found, settled.refundCents, "Money the shopping did not use");
    await notifyAdminsOfOrder(order.id, "errand-refund").catch(() => null);
  }
  await notifyCustomerOfOrder(order.id, {
    title: "Your shopping is done",
    body: [
      `We spent ${rand(settled.spentCents)} at ${errand.shopName} for ${order.publicId}.`,
      settled.refundCents > 0
        ? `${rand(settled.refundCents)} was not used and comes back to you.`
        : "",
      input.note ? `Your rider says: ${input.note}` : "",
      "Your slip is on the order page.",
    ]
      .filter(Boolean)
      .join(" "),
  }).catch(() => null);
  return { ok: true };
}

async function openRefund({ order }: Found, amountCents: number, reason: string) {
  if (amountCents <= 0 || (await hasOpenRefundCase(order.id))) return;
  await createRefundCase({
    orderId: order.id,
    publicId: order.publicId,
    amountCents,
    reason,
    actor: "buy-for-me",
  });
}

/**
 * Opens the refund for a cancelled request. Nothing bought means everything goes back, delivery
 * included. Once goods were bought the unspent part is already on its way, and what happens to
 * the rest is for an admin to decide.
 */
export async function refundCancelledErrand(ref: string) {
  const found = await findErrandOrder(ref);
  if (!found || found.order.status !== "CANCELLED" || found.order.paymentStatus !== "PAID") return;
  if (found.errand.purchase) return;
  await openRefund(found, found.order.totalCents, "Cancelled before anything was bought");
}

/** An admin has paid the refund out (in Ozow or by bank transfer). */
export async function recordRefundPaid(
  found: Found,
  input: { reference: string; actor: string },
): Promise<ErrandResult> {
  const { order, errand } = found;
  if (errand.refundPaidAt || !(await hasOpenRefundCase(order.id))) {
    return refused("There is no open refund on this request.");
  }
  const full = !errand.purchase;
  const amountCents = errand.purchase?.refundCents ?? order.totalCents;
  const saved = await saveErrand(
    found,
    { ...errand, refundPaidAt: new Date().toISOString(), refundReference: input.reference },
    // Only a request where nothing was bought is refunded as a whole.
    full && order.status === "CANCELLED" ? { status: "REFUNDED" } : {},
  );
  if (!saved) return refused(CHANGED);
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

/** The rider has given unspent shopping money back to Lethela. */
export async function recordMoneyReturned(
  found: Found,
  input: { actor: string },
): Promise<ErrandResult> {
  const { order, errand } = found;
  if (!errand.money || errand.money.returnedAt) {
    return refused("No shopping money is out for this request.");
  }
  if (!errand.purchase && order.status === "PICKED_UP") return refused(CHANGED);
  const amountCents = riderHoldsCents(errand);
  const money = { ...errand.money, returnedAt: new Date().toISOString() };
  // Given back before shopping: another rider can now be sent the money.
  const next: Errand = errand.purchase
    ? { ...errand, money }
    : { ...errand, money: undefined, earlierMoney: [...(errand.earlierMoney || []), money] };
  if (!(await saveErrand(found, next))) return refused(CHANGED);
  await recordOrderEvent({
    orderId: order.id,
    publicId: order.publicId,
    type: "SHOPPING_MONEY_RETURNED",
    actor: input.actor,
    note: rand(amountCents),
  });
  return { ok: true };
}

/**
 * Why a buy-for-me order may not take this status yet, or null. Shopping is only done once the
 * slip is in, and a rider who has the money cannot simply pass the request on.
 */
export function errandStatusProblem(itemsJson: string | null | undefined, nextStatus: string) {
  const errand = parseErrand(itemsJson);
  if (!errand) return null;
  if (nextStatus === "PICKED_UP" && !errand.purchase) {
    return "Add the till slip and the amount on the rider dashboard first.";
  }
  if (nextStatus === "READY_FOR_PICKUP" && errand.money && !errand.money.returnedAt) {
    return "The shopping money is already with the rider. Lethela must get it back before another rider can take this.";
  }
  return null;
}

/** Everything the admin panel shows: requests in progress, and any with money still to settle. */
export async function listErrandsForAdmin() {
  const orders = await prisma.order.findMany({
    where: { vendor: { slug: ERRAND_STORE_SLUG }, paymentStatus: "PAID" },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      ...errandOrderSelect,
      createdAt: true,
      assignedRider: { select: { fullName: true, phone: true } },
    },
  });
  const rows = await Promise.all(
    orders.map(async (order) => {
      const errand = parseErrand(order.itemsJson);
      if (!errand) return null;
      const payload = JSON.parse(order.itemsJson || "{}");
      return {
        ref: order.publicId,
        status: order.status,
        createdAt: order.createdAt.toISOString(),
        totalCents: order.totalCents,
        shopName: errand.shopName,
        shopArea: errand.shopArea,
        budgetCents: errand.budgetCents,
        customerName: String(payload.deliveryDetails?.customerName || ""),
        customerPhone: String(payload.deliveryDetails?.customerPhone || ""),
        lines: shoppingList(payload.items),
        riderName: order.assignedRider?.fullName || null,
        riderPhone: order.assignedRider?.phone || null,
        needsMoney: order.status === "RIDER_ASSIGNED" && !errand.money,
        money: errand.money
          ? {
              method: ERRAND_MONEY_METHODS[errand.money.method],
              reference: errand.money.reference,
              amountCents: errand.money.amountCents,
            }
          : null,
        spentCents: errand.purchase?.spentCents ?? null,
        slipUrl: errand.purchase
          ? `/api/files?path=${encodeURIComponent(errand.purchase.slipPath)}`
          : null,
        riderHoldsCents: riderHoldsCents(errand),
        refundCents:
          !errand.refundPaidAt && (await hasOpenRefundCase(order.id))
            ? (errand.purchase?.refundCents ?? order.totalCents)
            : 0,
      };
    }),
  );
  const finished = ["DELIVERED", "CANCELLED", "REFUNDED", "FAILED"];
  return rows
    .filter((row) => row !== null)
    .filter(
      (row) => !finished.includes(row.status) || row.refundCents > 0 || row.riderHoldsCents > 0,
    );
}
export type AdminErrand = Awaited<ReturnType<typeof listErrandsForAdmin>>[number];
