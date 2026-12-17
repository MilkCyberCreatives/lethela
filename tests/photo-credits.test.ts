import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("the terms page credits Open Food Facts for product photos", async () => {
  const terms = await readFile("src/app/terms/page.tsx", "utf8");
  assert.match(terms, /Photo credits/);
  assert.match(terms, /Open Food Facts/);
  assert.match(terms, /creativecommons\.org\/licenses\/by-sa/);
});
