import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  bestSpecialFor,
  priceWithSpecial,
  specialStorePriceCents,
  type ActiveSpecial,
} from "../src/lib/special-pricing";
import { pickSuggestions, suggestionKind } from "../src/lib/cart-suggestions";

const special = (over: Partial<ActiveSpecial>): ActiveSpecial => ({
  id: "s",
  vendorId: "v1",
  productId: null,
  title: "Weekend deal",
  discountPct: 10,
  endsAt: new Date(Date.now() + 86_400_000),
  ...over,
});

test("a special lowers the store's price, then Lethela's markup is added", () => {
  assert.equal(specialStorePriceCents(10_000, 20), 8_000);
  assert.equal(specialStorePriceCents(10_000, 95), 1_000); // capped at 90%
  const price = priceWithSpecial(2_400, special({ discountPct: 25 }));
  assert.equal(price.storePriceCents, 1_800);
  assert.equal(price.priceCents, 1_950); // R18 + 8% = R19.44 -> R19.50
  assert.equal(price.wasPriceCents, 2_600);
  assert.equal(price.discountPct, 25);
});

test("without a special the price is the normal customer price", () => {
  const price = priceWithSpecial(2_400, null);
  assert.deepEqual(price, {
    priceCents: 2_600,
    wasPriceCents: null,
    storePriceCents: 2_400,
    specialTitle: null,
    discountPct: null,
  });
});

test("the best special wins and only applies to its own store and product", () => {
  const specials = [
    special({ id: "a", discountPct: 10 }),
    special({ id: "b", productId: "p1", discountPct: 30 }),
    special({ id: "c", vendorId: "v2", discountPct: 50 }),
  ];
  assert.equal(bestSpecialFor(specials, "v1", "p1")?.id, "b");
  assert.equal(bestSpecialFor(specials, "v1", "p2")?.id, "a");
  assert.equal(bestSpecialFor(specials, "v1", null)?.id, "a"); // menu items: store-wide only
  assert.equal(bestSpecialFor(specials, "v3", "p1"), null);
});

test("drinks, mixers and snacks are recognised; cups and straws are not suggested", () => {
  assert.equal(suggestionKind("Coca Cola 2L Plastic"), "mixer");
  assert.equal(suggestionKind("Red Bull 250ml"), "mixer");
  assert.equal(suggestionKind("4kg Ice Bag"), "mixer");
  assert.equal(suggestionKind("Simba Creamy Cheddar Flavour 120g"), "snack");
  assert.equal(suggestionKind("Powerade Naartjie Flavoured 500ml"), "drink");
  assert.equal(suggestionKind("500ml Plastic Cup"), null);
  assert.equal(suggestionKind("Aro Paper Straws White"), null);
  assert.equal(suggestionKind("Castle Lager 750ml"), null);
});

test("suggestions skip cart items and lead with mixers when the cart has liquor", () => {
  const items = [
    { id: "chips", name: "Simba Salt & vinegar 120g", image: "x" },
    { id: "coke", name: "Coca Cola 2L", image: "x" },
    { id: "ice", name: "Ice 2kg", image: null },
    { id: "doritos", name: "Doritos Cheese Supreme 145g", image: "x" },
    { id: "beer", name: "Castle Lager 750ml", image: "x" },
  ];
  const withLiquor = pickSuggestions(items, { exclude: new Set(["coke"]), cartHasAlcohol: true });
  assert.deepEqual(
    withLiquor.map((item) => item.id),
    ["ice", "chips", "doritos"],
  );
  const food = pickSuggestions(items, { exclude: new Set(), cartHasAlcohol: false, limit: 3 });
  assert.deepEqual(
    food.map((item) => item.id),
    ["coke", "chips", "ice"],
  );
});

test("cart, checkout and payment all use the same prices and suggestions", async () => {
  const read = (path: string) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
  const [cart, checkout, payment, store] = await Promise.all([
    read("src/components/CartDrawer.tsx"),
    read("src/app/checkout/page.tsx"),
    read("src/app/api/payments/ozow/create/route.ts"),
    read("src/app/vendors/[slug]/page.tsx"),
  ]);
  for (const text of [cart, checkout]) {
    assert.match(text, /<CartSuggestions shortfallCents=\{shortfall\} \/>/);
    assert.match(text, /useCartPriceSync\(/);
  }
  assert.match(payment, /getActiveSpecials\(\[vendorId\]\)/);
  assert.match(store, /getActiveSpecials\(\[vendor\.id\]\)/);
});
