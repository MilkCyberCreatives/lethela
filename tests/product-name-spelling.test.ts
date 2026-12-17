import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  describeSpellingFixes,
  editDistance,
  suggestWord,
  tidyProductName,
} from "@/lib/product-name-spelling";

test("common typing slips in product names are fixed", () => {
  assert.equal(tidyProductName("Kix Rasberry Peach 440ml").name, "Kix Raspberry Peach 440ml");
  assert.equal(tidyProductName("Sirnoff Berry Twist 660ml").name, "Smirnoff Berry Twist 660ml");
  assert.equal(tidyProductName("Tonic wate 200ml").name, "Tonic water 200ml");
  assert.equal(tidyProductName("Chiken kota").name, "Chicken kota");
});

test("a name in capitals is put in normal case and units are tidied", () => {
  const result = tidyProductName("500 BURN ERNEGY DRINK ORIGINAL");
  assert.equal(result.name, "500 Burn Energy Drink Original");
  assert.deepEqual(result.fixes, [{ from: "ERNEGY", to: "Energy" }]);
  assert.equal(tidyProductName("KWV 3 YEAR BRANDY 750ML").name, "KWV 3 Year Brandy 750ml");
  assert.equal(tidyProductName("4TH STREET SWEET ROSE 5LT").name, "4th Street Sweet Rose 5L");
});

test("till short forms are written out", () => {
  assert.equal(tidyProductName("R W NAT SWT RED 1L").name, "R W Natural Sweet Red 1L");
  assert.equal(tidyProductName("Mainstay Mojito Flav 440ml").name, "Mainstay Mojito Flavour 440ml");
});

test("real words and brands are never swapped for other words", () => {
  for (const name of [
    "Smirnoff Storm 660ml",
    "Flying Fish Pressed Mint",
    "Durbanville Hills Shiraz",
    "Cape Style Crisp Blanc",
    "Guinness Smooth Creamy",
    "Autumn Harvest Late Harvest 5L",
    "Remy Martins VSOP",
    "Mala and pap",
    "Kota with chips",
  ]) {
    assert.deepEqual(tidyProductName(name).fixes, [], name);
  }
});

test("a word it does not know is left exactly as typed", () => {
  assert.equal(suggestWord("zibuyile"), null);
  assert.equal(tidyProductName("Gogo Zibuyile's Special").name, "Gogo Zibuyile's Special");
  assert.equal(tidyProductName("  Kota   deluxe ").changed, true);
  assert.equal(tidyProductName("Kota deluxe").changed, false);
});

test("edit distance counts a swapped pair of letters as one change", () => {
  assert.equal(editDistance("chcken", "chicken"), 1);
  assert.equal(editDistance("teh", "the"), 1);
  assert.equal(editDistance("abc", "xyz", 1), 2);
});

test("the store is told what was fixed", () => {
  assert.equal(
    describeSpellingFixes([{ from: "Rasberry", to: "Raspberry" }]),
    "Fixed spelling: Rasberry → Raspberry.",
  );
  assert.equal(describeSpellingFixes([]), "");
});

test("new products and menu items are fixed; edits keep what the store types", async () => {
  const create = await readFile("src/app/api/vendor/products/route.ts", "utf8");
  assert.match(create, /tidyProductName\(parsed\.data\.name\)/);
  const menu = await readFile("src/app/api/vendors/menu/items/route.ts", "utf8");
  assert.match(menu, /name: tidied\.name/);
  const edit = await readFile("src/app/api/vendor/products/[id]/route.ts", "utf8");
  assert.match(edit, /nameChangeIsSpellingFix/);
  assert.doesNotMatch(edit, /name: tidy/);
});
