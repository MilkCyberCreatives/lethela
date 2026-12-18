import test from "node:test";
import assert from "node:assert/strict";
import { calculateOrderFinancials } from "../src/lib/order-financials";

test("order financials reconcile customer charge and recipient payouts", () => {
  const result = calculateOrderFinancials({
    subtotalCents: 10_000,
    deliveryFeeCents: 2_500,
    riderTipCents: 700,
    platformCommissionBps: 1_500,
  });
  assert.deepEqual(result, {
    subtotalCents: 10_000,
    storeSubtotalCents: 10_000,
    deliveryFeeCents: 2_500,
    riderTipCents: 700,
    commissionCents: 1_500,
    markupCents: 0,
    platformFeeCents: 1_500,
    vendorPayoutCents: 8_500,
    riderPayoutCents: 3_200,
    totalCents: 13_200,
  });
  assert.equal(result.vendorPayoutCents + result.platformFeeCents, result.subtotalCents);
});

test("financials clamp negative values and excessive commission", () => {
  const result = calculateOrderFinancials({
    subtotalCents: 501,
    deliveryFeeCents: -10,
    riderTipCents: -50,
    platformCommissionBps: 50_000,
  });
  assert.equal(result.platformFeeCents, 501);
  assert.equal(result.vendorPayoutCents, 0);
  assert.equal(result.riderPayoutCents, 0);
  assert.equal(result.totalCents, 501);
});

// Owner, 18 Dec 2026: stores keep their full prices; Lethela earns the markup in item prices.
test("the markup goes to Lethela, never taken from the store or rider", () => {
  const result = calculateOrderFinancials({
    subtotalCents: 16_500,
    storeSubtotalCents: 15_200,
    deliveryFeeCents: 3_000,
    riderTipCents: 1_000,
  });
  assert.equal(result.vendorPayoutCents, 15_200);
  assert.equal(result.riderPayoutCents, 4_000);
  assert.equal(result.markupCents, 1_300);
  assert.equal(result.platformFeeCents, 1_300);
  assert.equal(result.totalCents, 20_500);
  assert.equal(
    result.vendorPayoutCents + result.riderPayoutCents + result.platformFeeCents,
    result.totalCents,
  );
});

test("a store subtotal above the customer subtotal never pays the store more", () => {
  const result = calculateOrderFinancials({
    subtotalCents: 1_000,
    storeSubtotalCents: 5_000,
    deliveryFeeCents: 0,
  });
  assert.equal(result.vendorPayoutCents, 1_000);
  assert.equal(result.platformFeeCents, 0);
});
