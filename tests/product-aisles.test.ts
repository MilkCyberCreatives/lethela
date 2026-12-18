import assert from "node:assert/strict";
import { test } from "node:test";
import { groupIntoAisles } from "../src/lib/product-aisles";

test("a drinks store is grouped into aisles in shopping order", () => {
  const aisles = groupIntoAisles([
    { name: "Coca Cola 1L", priceCents: 2000 },
    { name: "Castle Lite 660ml NRB", priceCents: 2500, isAlcohol: true },
    { name: "Gordons Dry Gin 750ml", priceCents: 21000, isAlcohol: true },
    { name: "Simba Zinger Wings 120g", priceCents: 2100 },
    { name: "Ice 2kg", priceCents: 4000 },
    { name: "Savanna Dry 330ml", priceCents: 2200, isAlcohol: true },
    { name: "Mayfair", priceCents: 35000, isAlcohol: true },
  ]);
  assert.deepEqual(
    aisles.map((aisle) => aisle.title),
    ["Beer", "Cider", "Spirits", "Soft drinks", "Snacks", "Ice & extras", "More"],
  );
});

test("photos come first within an aisle", () => {
  const [beer] = groupIntoAisles([
    { name: "Amstel 660ml", priceCents: 2500, isAlcohol: true },
    { name: "Heineken 330ml", priceCents: 2000, isAlcohol: true, image: "/h.jpg" },
  ]);
  assert.equal(beer.items[0].name, "Heineken 330ml");
});

test("a store with no recognised types gets a single aisle", () => {
  const aisles = groupIntoAisles([
    { name: "Loaded Kota", priceCents: 4900 },
    { name: "Beef Burger", priceCents: 6000 },
  ]);
  assert.equal(aisles.length, 1);
});
