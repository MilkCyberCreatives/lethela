import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildVocabulary, correctTokens, synonymWords, tokenize } from "../src/lib/search-match";

const vocabulary = buildVocabulary([
  "Black Label 750ml Beer",
  "Coca Cola 2L Soft drink",
  "Castle Lager 330ml Beer",
  "Heineken 650ml Beer",
  "Klipfontein Tavern",
  "Simba Zinger Wings 120g Snack",
  ...synonymWords(),
]);

test("short typos are corrected to a catalogue word", () => {
  assert.deepEqual(correctTokens(tokenize("blak label"), vocabulary), ["black", "label"]);
  assert.deepEqual(correctTokens(tokenize("cok"), vocabulary), ["coke"]);
  assert.deepEqual(correctTokens(tokenize("tavren"), vocabulary), ["tavern"]);
});

test("half-typed words are completed; words that already match are left alone", () => {
  assert.deepEqual(correctTokens(tokenize("heine"), vocabulary), ["heineken"]);
  assert.equal(correctTokens(tokenize("black label"), vocabulary), null);
  assert.equal(correctTokens(tokenize("2l"), vocabulary), null);
});

test("nonsense stays unmatched rather than becoming a random product", () => {
  assert.equal(correctTokens(tokenize("zzqx"), vocabulary), null);
});

test("search page shows stores first, spelling help and a way to ask for an item", () => {
  const page = readFileSync("src/app/search/page.tsx", "utf8");
  assert.match(page, /searchCatalogDetailed\(query/);
  assert.match(page, /Showing results for/);
  assert.match(page, /Ask us to stock it/);
  assert.ok(page.indexOf(">Shops<") < page.indexOf("<ProductCard"));
});

test("home search opens the results page and suggestions link to the right place", () => {
  const hero = readFileSync("src/components/Hero.tsx", "utf8");
  assert.match(hero, /router\.push\(`\/search\?q=\$\{encodeURIComponent\(query\)\}`\)/);
  assert.match(hero, /`\/products\/\$\{suggestion\.id\}`/);
  assert.doesNotMatch(hero, /score \* 100/);
});

test("mixed results keep liquor behind a link; liquor-only searches open the 18+ check", () => {
  const page = readFileSync("src/app/search/page.tsx", "utf8");
  assert.match(page, /const showLiquor = ageVerified \|\| onlyLiquor \|\| askedForLiquor;/);
  assert.match(page, /Show 18\+ items/);
  assert.match(page, /<SearchAgeGate query=\{query\} \/>/);
});

test("suggestions leave liquor out until the 18+ check is confirmed", () => {
  const route = readFileSync("src/app/api/ai/semantic-search/route.ts", "utf8");
  assert.match(route, /ageVerified \? hits : hits\.filter\(\(hit\) => !hit\.isAlcohol\)/);
});
