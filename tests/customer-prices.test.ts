import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  MIN_ORDER_CENTS,
  PRICE_MARKUP_BPS,
  customerPriceCents,
  minimumOrderShortfallCents,
} from "../src/lib/pricing";

const read = (path: string) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

// Owner, 18 Dec 2026: 8% on the store's price, rounded up to the next 50c; R50 minimum order.
test("the markup is 8% and the minimum order is R50", () => {
  assert.equal(PRICE_MARKUP_BPS, 800);
  assert.equal(MIN_ORDER_CENTS, 5_000);
});

test("customer prices add 8% and round up to the next 50c", () => {
  assert.equal(customerPriceCents(2_400), 2_600); // R25.92 -> R26.00
  assert.equal(customerPriceCents(1_500), 1_650); // R16.20 -> R16.50
  assert.equal(customerPriceCents(13_300), 14_400); // R143.64 -> R144.00
  assert.equal(customerPriceCents(28_000), 30_250); // R302.40 -> R302.50
  assert.equal(customerPriceCents(2_500), 2_700); // R27.00 exactly stays R27.00
  assert.equal(customerPriceCents(1), 50);
});

test("a customer price is never below the store price, and free stays free", () => {
  assert.equal(customerPriceCents(0), 0);
  assert.equal(customerPriceCents(-500), 0);
  for (let cents = 1; cents <= 100_000; cents += 37) {
    const price = customerPriceCents(cents);
    assert.ok(price >= Math.round(cents * 1.08), `price for ${cents}`);
    assert.ok(price < cents * 1.08 + 50, `rounding for ${cents}`);
    assert.equal(price % 50, 0);
  }
});

test("the minimum order shortfall counts down to zero", () => {
  assert.equal(minimumOrderShortfallCents(0), 0);
  assert.equal(minimumOrderShortfallCents(3_800), 1_200);
  assert.equal(minimumOrderShortfallCents(5_000), 0);
  assert.equal(minimumOrderShortfallCents(9_000), 0);
});

test("no page or checkout still charges a service fee or small-order fee", async () => {
  for (const path of [
    "src/components/CartDrawer.tsx",
    "src/app/checkout/page.tsx",
    "src/app/api/payments/ozow/create/route.ts",
    "src/lib/pricing.ts",
  ]) {
    const text = await read(path);
    assert.doesNotMatch(text, /customerFees|serviceFeeCents|smallOrderFeeCents/, path);
  }
});

test("payment charges customer prices worked out from the store's prices", async () => {
  const payment = await read("src/app/api/payments/ozow/create/route.ts");
  assert.match(payment, /priceWithSpecial\(\s*resolved!\.priceCents,/);
  assert.match(payment, /storeSubtotalCents/);
  assert.match(payment, /minimumOrderShortfallCents\(/);
});

test("every page that shows a product price shows the customer price", async () => {
  for (const path of [
    "src/lib/home-data.ts",
    "src/lib/search.ts",
    "src/lib/sqlite-catalog.ts",
    "src/app/vendors/[slug]/page.tsx",
    "src/app/products/[id]/page.tsx",
    "src/app/categories/[category]/page.tsx",
    "src/app/feeds/google-merchant.xml/route.ts",
  ]) {
    assert.match(
      await read(path),
      /customerPriceCents\(|withCustomerPrice\(|priceWithSpecial\(/,
      path,
    );
  }
});
