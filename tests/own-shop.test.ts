import test from "node:test";
import assert from "node:assert/strict";
import { storeOwnerRole } from "../src/lib/auth-roles";
import { DEPARTED_STORES } from "../src/lib/departed-stores";
import { OwnShopSchema, storeSlug } from "../src/lib/managed-stores";
import { OWN_SHOP, ownShopItemProblem } from "../src/lib/own-shop";
import { isPublicCatalogVendor } from "../src/lib/public-catalog";
import { isTestStoreName } from "../src/lib/vendor-readiness";

const shop = {
  phone: "0720000001",
  address: "Stand 1",
  suburb: "Test Suburb",
  city: "Test City",
  province: "Gauteng",
  openDays: [1],
  items: [{ name: "Bread", priceCents: 1800 }],
};
const problem = (change: object) =>
  OwnShopSchema.safeParse({ ...shop, ...change }).error?.issues[0]?.message;

test("Lethela's own shop is a public store, although other Lethela stores are test accounts", () => {
  assert.equal(isTestStoreName(OWN_SHOP.name), false);
  assert.equal(isTestStoreName("Lethela Owner Store"), true);
  assert.equal(isPublicCatalogVendor(OWN_SHOP), true);
  assert.equal(storeSlug(OWN_SHOP.name), OWN_SHOP.slug);
});

test("the own shop never matches a store that left, so its messages are not blocked", () => {
  for (const store of DEPARTED_STORES) {
    assert.ok(!OWN_SHOP.slug.startsWith(store.slug));
    assert.ok(!OWN_SHOP.name.toLowerCase().includes(store.name.toLowerCase()));
  }
});

test("the own shop needs a full address, an open day and an item before it is saved", () => {
  assert.equal(problem({}), undefined);
  assert.match(problem({ address: "" })!, /full address/);
  assert.match(problem({ openDays: [] })!, /open day/);
  assert.match(problem({ items: [] })!, /at least one item/);
  assert.match(problem({ openMin: 600, closeMin: 540 })!, /after opening/);
});

test("the own shop can't list alcohol or tobacco, but can list everyday goods", () => {
  assert.match(problem({ items: [{ name: "Castle Lite 6 pack", priceCents: 9000 }] })!, /licence/);
  assert.match(ownShopItemProblem("Cigarettes")!, /tobacco/);
  assert.equal(ownShopItemProblem("Ginger beer 2L"), null);
  assert.equal(ownShopItemProblem("Panado"), null);
});

test("owning a store never demotes Lethela's owner or staff", () => {
  assert.equal(storeOwnerRole("OWNER"), "OWNER");
  assert.equal(storeOwnerRole("ADMIN"), "ADMIN");
  assert.equal(storeOwnerRole("CUSTOMER"), "VENDOR");
  assert.equal(storeOwnerRole(undefined), "VENDOR");
});
