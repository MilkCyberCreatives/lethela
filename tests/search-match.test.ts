import assert from "node:assert/strict";
import { test } from "node:test";
import { editDistance, lexicalScore, tokenize } from "../src/lib/search-match";

const score = (query: string, text: string) => lexicalScore(tokenize(query), text);

test("brand names match, typos included", () => {
  assert.ok(score("heineken", "Heineken 330ml NRB") >= 1);
  assert.ok(score("hieneken", "Heineken 330ml NRB") > 0.3);
  assert.ok(score("castel", "Castle Lager 750ml") > 0.3);
  assert.ok(score("savana", "Savanna Dry 330ml") > 0.3);
  assert.ok(score("smirnof", "Smirnoff 1818 750ml") > 0.3);
  assert.ok(score("hennesy", "Hennessy VSOP 750ml") > 0.3);
});

test("short words need an exact match, and the first letter must agree", () => {
  assert.equal(score("case", "Cape Style Natural Sweet Red 1L"), 0);
  assert.equal(score("chips", "Three Ships Mash Tun 750ml"), 0);
});

test("shoppers' words find the products", () => {
  assert.ok(score("coke", "Coca Cola 500ml Can") > 0.5);
  assert.ok(score("redbull", "Red Bull 250ml") > 0.5);
  assert.ok(score("mixers", "Schweppes Tonic Water 1L") > 0.3);
  assert.ok(score("chips", "Simba Zinger Wings 120g") > 0.3);
  assert.ok(score("coca cola", "Coca-Cola 2L") >= 1);
});

test("a whole word ranks above the start of a longer word", () => {
  assert.ok(score("gin", "Gordons Dry Gin 750ml") > score("gin", "Schweppes Ginger Ale 1L"));
});

test("every word of the search should match", () => {
  assert.ok(score("castle lite", "Castle Lite 660ml") > score("castle lite", "Castle Lager 750ml"));
});

test("edit distance counts a swap of neighbouring letters as one typo", () => {
  assert.equal(editDistance("hieneken", "heineken"), 1);
  assert.equal(editDistance("castel", "castle"), 1);
  assert.equal(editDistance("abc", "abc"), 0);
  assert.equal(editDistance("kota", "whisky", 2), 3);
});
