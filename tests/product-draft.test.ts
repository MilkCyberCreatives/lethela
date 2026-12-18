import { test } from "node:test";
import assert from "node:assert/strict";
import {
  describeDraft,
  hasDraftChanges,
  mergeDraft,
  parseDraft,
  withDraft,
} from "../src/lib/product-draft";

const live = {
  name: "Hunters Dry 330ml",
  slug: "hunters-dry-330ml",
  description: null,
  priceCents: 2500,
  image: null,
  isAlcohol: true,
  abv: 4.5,
};

test("a real change waits, unchanged fields from the full form do not", () => {
  const draft = mergeDraft(null, { ...live, image: "/files/a.webp", description: "" }, live);
  assert.deepEqual(draft, { image: "/files/a.webp" });
});

test("a later edit adds to what is waiting, and undoing a field drops it", () => {
  let draft = mergeDraft(null, { image: "/files/a.webp", priceCents: 2700 }, live);
  draft = mergeDraft(draft, { name: "Hunters Dry 330ml NRB" }, live);
  assert.deepEqual(draft, {
    image: "/files/a.webp",
    priceCents: 2700,
    name: "Hunters Dry 330ml NRB",
  });
  draft = mergeDraft(draft, { priceCents: 2500, image: null, name: "Hunters Dry 330ml NRB" }, live);
  assert.deepEqual(draft, { name: "Hunters Dry 330ml NRB" });
  draft = mergeDraft(draft, { name: "Hunters Dry 330ml" }, live);
  assert.equal(hasDraftChanges(draft), false);
});

test("the store sees its waiting version", () => {
  const shown = withDraft(live, { priceCents: 2700 });
  assert.equal(shown.priceCents, 2700);
  assert.equal(shown.name, live.name);
  assert.equal(withDraft(live, {}), live);
});

test("stored changes are read back safely", () => {
  assert.deepEqual(parseDraft('{"priceCents":2700,"image":"/x.webp","inStock":false,"name":5}'), {
    priceCents: 2700,
    image: "/x.webp",
  });
  assert.deepEqual(parseDraft("not json"), {});
  assert.deepEqual(parseDraft(null), {});
});

test("the summary names the changed fields", () => {
  assert.equal(describeDraft({ image: "x" }), "Photo");
  assert.equal(describeDraft({ image: "x", priceCents: 1 }), "Price and photo");
  assert.equal(describeDraft({ name: "a", image: "x", priceCents: 1 }), "Name, price and photo");
});
