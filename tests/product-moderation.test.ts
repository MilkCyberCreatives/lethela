import assert from "node:assert/strict";
import test from "node:test";
import { aiModerateProduct } from "@/lib/ai";

test("wine names that contain banned letters are allowed", async () => {
  for (const name of ["Chateau Rose 250ml", "Chateau Delrei Sweet Red 250ml", "Whatever Cider"]) {
    assert.equal(
      (await aiModerateProduct(name, "Wine from Klipfontein Tavern. 18+ only.")).allowed,
      true,
      name,
    );
  }
});

test("banned words are still refused", async () => {
  assert.equal((await aiModerateProduct("Hate speech T-shirt")).allowed, false);
  assert.equal((await aiModerateProduct("Toy weapons set")).allowed, false);
});
