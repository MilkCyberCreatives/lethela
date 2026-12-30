import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { storeOwnerRole } from "../src/lib/auth-roles";
import { ERRAND_STORE_SLUG, restrictedGoods } from "../src/lib/errands";
import { DEPARTED_STORES } from "../src/lib/departed-stores";
import { OWN_SHOP_SHELF } from "../src/lib/own-shop-shelf";
import { OWN_SHOP, isOwnShop } from "../src/lib/own-shop";

test("the shop link leads to Buy for me, never to a store page with an address", () => {
  const page = fs.readFileSync("src/app/vendors/[slug]/page.tsx", "utf8");
  assert.equal(OWN_SHOP.path, "/buy-for-me");
  assert.equal(page.match(/if \(isOwnShop\(slug\)\) redirect\(OWN_SHOP\.path\)/g)?.length, 2);
  assert.equal(isOwnShop("lethela-corner"), true);
  assert.equal(isOwnShop(ERRAND_STORE_SLUG), false);
});

test("every product on the shelf can be bought, appears once and has no price", () => {
  const names = OWN_SHOP_SHELF.flatMap((group) => [...group.items]);
  assert.ok(names.length >= 20);
  assert.equal(new Set(names).size, names.length);
  for (const name of names) {
    assert.equal(restrictedGoods(name), null, name);
    assert.ok(name.length >= 2 && name.length <= 140 && !/\bR\s?\d/.test(name), name);
  }
});

test("customers are told there is no shop to visit", () => {
  assert.match(OWN_SHOP.online, /online only/);
  assert.match(fs.readFileSync("src/app/buy-for-me/page.tsx", "utf8"), /OWN_SHOP\.online/);
});

test("the own shop shares nothing with a store that left", () => {
  for (const store of DEPARTED_STORES) {
    assert.ok(!OWN_SHOP.slug.startsWith(store.slug));
    assert.ok(!OWN_SHOP.name.toLowerCase().includes(store.name.toLowerCase()));
  }
});

test("owning a store never demotes Lethela's owner or staff", () => {
  assert.equal(storeOwnerRole("OWNER"), "OWNER");
  assert.equal(storeOwnerRole("ADMIN"), "ADMIN");
  assert.equal(storeOwnerRole("CUSTOMER"), "VENDOR");
  assert.equal(storeOwnerRole(undefined), "VENDOR");
});
