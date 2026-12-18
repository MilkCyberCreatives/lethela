import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { customerFees } from "../src/lib/pricing";

// Owner, 18 Dec 2026: 5% service fee (R5 minimum, R20 maximum) plus R5 under R50.
test("service fee is 5% of the item total within R5 and R20", () => {
  assert.equal(customerFees(15_000).serviceFeeCents, 750);
  assert.equal(customerFees(6_000).serviceFeeCents, 500);
  assert.equal(customerFees(40_000).serviceFeeCents, 2_000);
  assert.equal(customerFees(100_000).serviceFeeCents, 2_000);
});

test("small-order fee applies only under R50", () => {
  assert.equal(customerFees(4_999).smallOrderFeeCents, 500);
  assert.equal(customerFees(5_000).smallOrderFeeCents, 0);
  assert.deepEqual(customerFees(3_000), {
    serviceFeeCents: 500,
    smallOrderFeeCents: 500,
    totalFeeCents: 1_000,
  });
});

test("an empty cart has no fees", () => {
  assert.deepEqual(customerFees(0), {
    serviceFeeCents: 0,
    smallOrderFeeCents: 0,
    totalFeeCents: 0,
  });
});

test("cart, checkout and payment all charge the same fees", async () => {
  const [cart, checkout, payment] = await Promise.all(
    [
      "src/components/CartDrawer.tsx",
      "src/app/checkout/page.tsx",
      "src/app/api/payments/ozow/create/route.ts",
    ].map((path) => readFile(new URL(`../${path}`, import.meta.url), "utf8")),
  );
  for (const text of [cart, checkout, payment]) assert.match(text, /customerFees\(/);
  assert.match(cart, /Service fee/);
  assert.match(checkout, /Service fee/);
  assert.match(checkout, /Small order fee/);
});
