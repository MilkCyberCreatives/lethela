import assert from "node:assert/strict";
import test from "node:test";
import { inferProductCategory } from "@/lib/categories";

test("packaged chips are snacks whatever their flavour", () => {
  for (const name of [
    "Simba Zinger Wings 120g",
    "Simba KFC Original Recipe 120g",
    "Doritos Sweet Chilli Pepper 145",
    "Lays Potato Chips Salted 120g",
  ]) {
    assert.equal(
      inferProductCategory({ name, description: "Snacks and extras from Klipfontein Tavern." }),
      "Snacks",
      name,
    );
  }
});

test("ice, cups and straws are groceries, not food", () => {
  for (const name of [
    "Ice 2kg",
    "4kg Ice Bag",
    "Fomo Cup",
    "500ml Plastic Cup",
    "Aro Paper Straws White 66mm X 195mm",
  ]) {
    assert.equal(inferProductCategory({ name }), "Groceries", name);
  }
});

test("well-known drinks are drinks even without a description", () => {
  for (const name of ["Coca-Cola 1.25L", "Red Bull 250ml", "Fanta Orange 2L", "Iced Tea 500ml"]) {
    assert.equal(inferProductCategory({ name }), "Drinks", name);
  }
  assert.equal(inferProductCategory({ name: "Burger, chips and Coke combo" }), "Burger");
});

test("real food keeps its category", () => {
  assert.equal(inferProductCategory({ name: "6 piece chicken wings" }), "Wings");
  assert.equal(inferProductCategory({ name: "Quarter kota with chips" }), "Kota");
  assert.equal(inferProductCategory({ name: "Fried rice and chicken" }), "Chicken");
});

test("vendor and admin product lists fit a store with hundreds of items", async () => {
  const { readFile } = await import("node:fs/promises");
  for (const file of [
    "src/app/api/vendor/products/route.ts",
    "src/app/api/admin/products/route.ts",
  ]) {
    assert.match(await readFile(file, "utf8"), /take: 2000,/, file);
  }
});
