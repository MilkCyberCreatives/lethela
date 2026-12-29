import assert from "node:assert/strict";
import test from "node:test";
import { isInHouse, isLocalSqlite } from "../src/lib/in-house";

const FILE = { DATABASE_PROVIDER: "sqlite", DATABASE_URL: "file:/home/lethela/data/live.db" };

test("Lethela's own server never takes the local shortcuts", () => {
  assert.equal(isLocalSqlite({ ...FILE, LETHELA_IN_HOUSE: "true" }), false);
  assert.equal(isInHouse({ LETHELA_IN_HOUSE: "true" }), true);
  assert.equal(isInHouse({}), false);
});

test("a developer's SQLite file still does, and Vercel never does", () => {
  assert.equal(isLocalSqlite(FILE), true);
  assert.equal(isLocalSqlite({ DATABASE_URL: "file:./dev.db" }), true);
  assert.equal(isLocalSqlite({ ...FILE, VERCEL: "1" }), false);
  assert.equal(isLocalSqlite({ DATABASE_URL: "postgresql://a@b/c" }), false);
});
