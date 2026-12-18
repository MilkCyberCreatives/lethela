import assert from "node:assert/strict";
import { test } from "node:test";
import { productFactRows, productFacts } from "../src/lib/product-facts";

test("a case says how many items, their size and the price of each", () => {
  const facts = productFacts({
    name: "Case of 12: Castle Lite 660ml NRB",
    priceCents: 23000,
    isAlcohol: true,
  });
  assert.equal(facts.packCount, 12);
  assert.equal(facts.size, "660ml");
  assert.equal(facts.container, "non-returnable bottle");
  assert.equal(facts.kind, "Beer");
  assert.equal(facts.perItemCents, 1917);
  assert.equal(facts.summary, "12 × 660ml non-returnable bottles · R19.17 each");
  const rows = productFactRows(facts);
  assert.deepEqual(rows[0], { label: "You get", value: "Case of 12, priced as one item" });
  assert.ok(rows.some((row) => row.label === "Size of each" && row.value === "660ml"));
});

test("6-packs and leading counts are read as packs", () => {
  assert.equal(productFacts({ name: "6-pack: Corona 410ml Can" }).packCount, 6);
  assert.equal(productFacts({ name: "6 X Klipdrift & Cola 275ml" }).packCount, 6);
  assert.equal(productFacts({ name: "Bahama Strawberry 24 x440ml" }).packCount, 24);
  assert.equal(
    productFactRows(productFacts({ name: "6-pack: Corona 410ml Can" }))[0].value,
    "6-pack, priced as one item",
  );
});

test("single spirits are bottles, but an unstated cooler container is left out", () => {
  assert.equal(
    productFacts({ name: "Gordons Dry Gin 750ml", isAlcohol: true }).summary,
    "Single 750ml bottle",
  );
  const cooler = productFacts({ name: "M x d Vodka Guarana 440ml", isAlcohol: true });
  assert.equal(cooler.kind, "Spirit cooler");
  assert.equal(cooler.container, null);
  assert.equal(cooler.summary, "Single 440ml");
  assert.equal(
    productFacts({ name: "B&T Vodka & Grapefruit 440ml", isAlcohol: true }).kind,
    "Spirit cooler",
  );
  assert.equal(
    productFacts({ name: "Red Square Lime & Cranberry Can 440ml", isAlcohol: true }).container,
    "can",
  );
});

test("soft drinks are never read as liquor", () => {
  assert.equal(productFacts({ name: "Red Bull 250ml" }).kind, "Energy drink");
  assert.equal(productFacts({ name: "Stoney Ginger Beer 1.25L" }).kind, "Soft drink");
  assert.equal(
    productFacts({ name: "Cape Style Soft & Fruity Red 1L", isAlcohol: true }).kind,
    "Wine",
  );
  assert.equal(productFacts({ name: "Castle Milk Stout 750ml", isAlcohol: true }).kind, "Beer");
});

test("cups, straws and buckets get no bottle wording", () => {
  for (const name of ["500ml Plastic Cup", "Aro Paper Straws White 66mm X 195mm", "Ice Bucket"]) {
    const facts = productFacts({ name, priceCents: 500 });
    assert.equal(facts.kind, "Accessory", name);
    assert.equal(facts.container, null, name);
    assert.equal(facts.summary, null, name);
    assert.equal(facts.packCount, null, name);
  }
});

test("snacks are packets and combos are flagged", () => {
  assert.equal(productFacts({ name: "Simba Zinger Wings 120g" }).summary, "Single 120g packet");
  const combo = productFacts({ name: "Black Label 750ml Combo Deal", isAlcohol: true });
  assert.equal(combo.summary, "Combo deal");
  assert.match(productFactRows(combo)[0].value, /description/);
});

test("nothing is invented when the name has no facts", () => {
  const facts = productFacts({ name: "Mayfair", priceCents: 35000, isAlcohol: true });
  assert.equal(facts.summary, null);
  assert.deepEqual(productFactRows(facts), []);
});
