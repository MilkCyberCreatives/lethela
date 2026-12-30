import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { prisma } from "../src/lib/db";
import { moveOrder } from "../src/lib/order-move";
import { markRefundPaid } from "../src/lib/order-refunds";
import { storeMayChangeOrder } from "../src/lib/order-state";
import { isOpenRefund } from "../src/components/admin/AdminRefundCases";

/** Runs with a stand-in order and one open refund, and says how the order and the case end up. */
async function withOrder(
  order: { status: string; refundCents: number },
  run: () => Promise<unknown>,
) {
  const state = { ...order, caseClosed: false, events: 0 };
  const row = {
    id: "o1",
    publicId: "LET-1",
    ozowReference: null,
    userId: null,
    itemsJson: "{}",
    totalCents: 6000,
  };
  const db = prisma as unknown as Record<string, unknown>;
  const stubs: Record<string, unknown> = {
    order: {
      findFirst: async () => ({ ...row, status: state.status }),
      findUnique: async () => ({ ...row, status: state.status }),
      updateMany: async ({
        where,
        data,
      }: {
        where: { status: string };
        data: { status: string };
      }) => {
        if (where.status !== state.status) return { count: 0 };
        state.status = data.status;
        return { count: 1 };
      },
    },
    $queryRawUnsafe: async (sql: string) =>
      sql.includes("SUM(amount_cents)")
        ? [{ cents: state.caseClosed ? null : state.refundCents }]
        : [],
    $executeRawUnsafe: async (sql: string) => {
      if (sql.includes("UPDATE app_refund_cases")) state.caseClosed = true;
      if (sql.includes("INSERT INTO app_order_events")) state.events += 1;
      return 1;
    },
  };
  const real = Object.fromEntries(Object.keys(stubs).map((key) => [key, db[key]]));
  Object.assign(db, stubs);
  try {
    await run();
  } finally {
    Object.assign(db, real);
  }
  return state;
}

const input = { reference: "FNB 123", actor: "admin" };
const seen = (status: string) => ({ id: "o1", publicId: "LET-1", status, totalCents: 6000 });

test("two people changing an order at once: the first counts, the second is refused", async () => {
  const state = await withOrder({ status: "READY_FOR_PICKUP", refundCents: 0 }, async () => {
    const order = { id: "o1", status: "READY_FOR_PICKUP" };
    assert.equal(await moveOrder(order, { status: "RIDER_ASSIGNED" }), true);
    assert.equal(await moveOrder(order, { status: "CANCELLED" }), false);
  });
  assert.equal(state.status, "RIDER_ASSIGNED");
});

test("a full refund that is paid closes the case and marks the order refunded, once", async () => {
  const state = await withOrder({ status: "CANCELLED", refundCents: 6000 }, async () => {
    assert.deepEqual(await markRefundPaid(seen("CANCELLED"), input), { ok: true });
    const again = await markRefundPaid(seen("REFUNDED"), input);
    assert.equal(again.ok, false);
  });
  assert.equal(state.status, "REFUNDED");
  assert.equal(state.caseClosed, true);
});

test("a part refund closes the case and leaves the order delivered", async () => {
  const state = await withOrder({ status: "DELIVERED", refundCents: 1500 }, async () => {
    assert.deepEqual(await markRefundPaid(seen("DELIVERED"), input), { ok: true });
  });
  assert.equal(state.status, "DELIVERED");
  assert.equal(state.caseClosed, true);
});

test("a store can't undo a delivery a rider has started", () => {
  assert.equal(storeMayChangeOrder("PREPARING", "READY_FOR_PICKUP"), true);
  assert.equal(storeMayChangeOrder("RIDER_ASSIGNED", "READY_FOR_PICKUP"), false);
  assert.equal(storeMayChangeOrder("RIDER_ASSIGNED", "CANCELLED"), true);
  assert.equal(storeMayChangeOrder("PICKED_UP", "CANCELLED"), false);
  assert.equal(storeMayChangeOrder("ON_THE_WAY", "CANCELLED"), false);
});

test("open refunds are told apart from closed ones", () => {
  assert.equal(isOpenRefund({ status: "OPEN" }), true);
  assert.equal(isOpenRefund({ status: "COMPLETED" }), false);
});

test("the tracking page may refresh for longer than the server's 15 minute window", () => {
  const route = fs.readFileSync("src/app/api/orders/[ref]/route.ts", "utf8");
  const limit = Number(route.match(/limit: (\d+)/)?.[1] ?? 0);
  assert.ok(limit >= 2 * (15 * 5), `${limit} requests`);
});
