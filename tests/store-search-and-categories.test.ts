import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { hasDoorDetails } from "../src/lib/checkout-details";
import { filterStoreItems } from "../src/lib/store-search";
import { stockedFirst } from "../src/lib/stocked-categories";

const items = [
  { name: "Coca-Cola 1.25 L", description: null },
  { name: "Red Bull 250ml", description: "Energy drink" },
  { name: "Orange Juice 1L", description: null },
  { name: "Ice 2kg", description: null },
  { name: "Castle Lite 12 x 330ml", description: "Case of 12 cans" },
];
const names = (query: string) => filterStoreItems(items, query).map((item) => item.name);

test("searching inside a store finds items the way people type them", () => {
  assert.deepEqual(names("redbull"), ["Red Bull 250ml"]);
  assert.deepEqual(names("coke"), ["Coca-Cola 1.25 L"]);
  assert.deepEqual(names("ice"), ["Ice 2kg"], "juice is not ice");
  assert.deepEqual(names("castle 330"), ["Castle Lite 12 x 330ml"]);
  assert.deepEqual(names("CAST"), ["Castle Lite 12 x 330ml"]);
  assert.deepEqual(names("pizza"), []);
  assert.equal(names(" ").length, items.length, "an empty search shows everything");
});

test("categories with something to buy come first, and unknown stock keeps the order", () => {
  const order = ["Kota", "Groceries", "Drinks"];
  const same = (value: string) => value;
  assert.deepEqual(stockedFirst(order, same, new Set(["Drinks"])), ["Drinks", "Kota", "Groceries"]);
  assert.deepEqual(stockedFirst(order, same, null), order);
});

test("checkout needs more than a suburb before it lets someone pay", async () => {
  const none = { standNumber: " ", streetSection: "", landmark: "" };
  assert.equal(hasDoorDetails(none), false);
  assert.equal(hasDoorDetails({ ...none, landmark: "Blue gate" }), true);
  const page = await readFile("src/app/checkout/page.tsx", "utf8");
  assert.match(page, /!contactDetailsComplete \|\|\s+!addressComplete/);
});

test("the store page sends only card fields to the browser", async () => {
  const page = await readFile("src/app/vendors/[slug]/page.tsx", "utf8");
  assert.doesNotMatch(page, /aisles=\{aisles\}/);
});
