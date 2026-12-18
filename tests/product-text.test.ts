import test from "node:test";
import assert from "node:assert/strict";
import { productBlurb } from "../src/lib/product-text";

test("productBlurb hides filler that only repeats the store name", () => {
  assert.equal(
    productBlurb("Snacks and extras from Klipfontein Tavern.", "Klipfontein Tavern"),
    null,
  );
  assert.equal(productBlurb("Cold beer from Klipfontein Tavern", "Klipfontein Tavern"), null);
  assert.equal(productBlurb("Klipfontein Tavern", "Klipfontein Tavern"), null);
});

test("productBlurb keeps real descriptions", () => {
  assert.equal(
    productBlurb("Crunchy cheese tortilla chips, 145g bag.", "Klipfontein Tavern"),
    "Crunchy cheese tortilla chips, 145g bag.",
  );
  assert.match(
    productBlurb(
      "Slow-cooked beef with pap and chakalaka, a weekend favourite from Mama's Kitchen.",
      "Mama's Kitchen",
    ) || "",
    /pap/,
  );
});

test("productBlurb handles empty input", () => {
  assert.equal(productBlurb(null, "X"), null);
  assert.equal(productBlurb("  ", "X"), null);
});

test("productBlurb also hides filler with a size range in brackets", () => {
  assert.equal(
    productBlurb("Cold drink from Klipfontein Tavern (400ml-440ml range).", "Klipfontein Tavern"),
    null,
  );
});

test("productBlurb hides imported filler that ends with an 18+ note", () => {
  // Imported till categories were often wrong ("Whisky" for a spiced rum), so they are not shown.
  assert.equal(
    productBlurb(
      "Whisky from Klipfontein Tavern (750ml-1l range). 18+ only.",
      "Klipfontein Tavern",
    ),
    null,
  );
  assert.equal(
    productBlurb("Price is for a case of 12: 12 × 660ml bottles.", "Klipfontein Tavern"),
    "Price is for a case of 12: 12 × 660ml bottles.",
  );
});
