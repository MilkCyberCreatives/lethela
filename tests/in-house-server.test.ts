import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { fingerprint, kindOf, toSqlite, toSqliteIndex } from "../in-house/copy-format";
import { frontDoorPath, readFrontDoor } from "../in-house/front-door.mjs";
import { giveNextItsKeys } from "../in-house/next-keys";
import { addMissing } from "../in-house/schema";
import { createKeys, isSignedRequest, open, seal, signRequest } from "../in-house/seal";
import { movedSettings } from "../src/server/handover";

test("only the server's own key can ask for or open the copy", () => {
  const keys = createKeys();
  const time = "1000000";
  const signature = signRequest(keys, time, "body");
  assert.equal(isSignedRequest(keys, time, "body", signature, 1_000_500), true);
  assert.equal(isSignedRequest(keys, time, "other", signature, 1_000_500), false);
  assert.equal(isSignedRequest(keys, time, "body", signature, 9_000_000), false);
  assert.equal(isSignedRequest(createKeys(), time, "body", signature, 1_000_500), false);
  assert.equal(isSignedRequest({ sign: "", seal: "" }, time, "body", signature, 1_000_500), false);

  const sealed = seal(keys, Buffer.from("secret"));
  assert.equal(sealed.includes("secret"), false);
  assert.equal(open(keys, sealed).toString(), "secret");
  assert.throws(() => open(createKeys(), sealed));
  sealed[sealed.length - 1] ^= 1;
  assert.throws(() => open(keys, sealed));
});

test("PostgreSQL values become what Prisma keeps in SQLite", () => {
  assert.equal(toSqlite("time", "2026-12-29T13:46:00.123"), Date.UTC(2026, 11, 29, 13, 46, 0, 123));
  assert.equal(toSqlite("time-text", "2026-12-29T13:46:00.123456"), "2026-12-29 13:46:00");
  assert.equal(toSqlite("boolean", true), 1);
  assert.equal(toSqlite("integer", 0), 0);
  assert.equal(toSqlite("text", ""), "");
  assert.equal(toSqlite("text", null), null);
  assert.equal(kindOf("Order", "timestamp(3) without time zone"), "time");
  assert.equal(kindOf("app_order_notification_logs", "timestamp without time zone"), "time-text");
  assert.throws(() => kindOf("Order", "jsonb"));
  assert.throws(() => kindOf("Order", "text[]"));
});

test("the fingerprint ignores row order and notices any change", () => {
  const rows = [
    ["a", 1],
    ["b", null],
  ];
  assert.equal(fingerprint(rows), fingerprint([...rows].reverse()));
  assert.notEqual(
    fingerprint(rows),
    fingerprint([
      ["a", 1],
      ["b", ""],
    ]),
  );
});

test("a new version adds what its database needs and keeps what is there", () => {
  const db = new DatabaseSync(":memory:");
  const before = `-- CreateTable\nCREATE TABLE "Shop" (\n "id" TEXT NOT NULL PRIMARY KEY,\n "name" TEXT NOT NULL\n);\n`;
  addMissing(db, before);
  db.exec(`INSERT INTO "Shop" VALUES ('1', 'Kasi; market')`);
  const after = `CREATE TABLE "Shop" (\n "id" TEXT NOT NULL PRIMARY KEY,\n "name" TEXT NOT NULL,\n "open" BOOLEAN NOT NULL DEFAULT true,\n "note" TEXT\n);\n\nCREATE TABLE "New" ("id" TEXT NOT NULL PRIMARY KEY);\n\nCREATE UNIQUE INDEX "Shop_name_key" ON "Shop"("name");\n`;
  assert.deepEqual(addMissing(db, after), ["Shop.open", "Shop.note", "New", "Shop_name_key"]);
  assert.deepEqual(addMissing(db, after), []);
  assert.deepEqual(
    { ...db.prepare(`SELECT * FROM "Shop"`).get() },
    { id: "1", name: "Kasi; market", open: 1, note: null },
  );
  // A column that cannot be filled in stops the update and changes nothing.
  const bad = `CREATE TABLE "Shop" ("id" TEXT NOT NULL PRIMARY KEY, "must" TEXT NOT NULL);\n`;
  assert.throws(() => addMissing(db, bad), /needs a default/);
});

test("the server only answers what came through the front door", () => {
  const door = frontDoorPath("secret");
  assert.equal(readFrontDoor(`${door}/search?q=kota`, "secret"), "/search?q=kota");
  assert.equal(readFrontDoor(`${door}/`, "secret"), "/");
  assert.equal(readFrontDoor(door, "secret"), "/");
  assert.equal(readFrontDoor(`${door}?a=1`, "secret"), "/?a=1");
  assert.equal(readFrontDoor("/search", "secret"), null);
  assert.equal(readFrontDoor(`${frontDoorPath("other")}/search`, "secret"), null);
  assert.throws(() => frontDoorPath(""));
});

test("only Lethela's own settings move", () => {
  assert.deepEqual(
    movedSettings({
      NEXTAUTH_SECRET: "a",
      NEXT_PUBLIC_SITE_URL: "b",
      OZOW_PRIVATE_KEY: "c",
      DATABASE_URL: "d",
      POSTGRES_PASSWORD: "e",
      AWS_SECRET_ACCESS_KEY: "f",
      VERCEL_OIDC_TOKEN: "g",
      PGPASSWORD: "h",
      EMPTY: "",
    }),
    { NEXTAUTH_SECRET: "a", NEXT_PUBLIC_SITE_URL: "b", OZOW_PRIVATE_KEY: "c" },
  );
});

test("every setting the code reads moves, or is known to stay", () => {
  // Set by the server itself (in-house/app.ts), by Vercel, or for this computer's own files.
  const stays =
    /^(VERCEL|DATABASE_|LETHELA_|NODE_ENV$|NEXT_PHASE$|NEXT_RUNTIME$|STORAGE_(LOCAL|PRIVATE|PUBLIC)_|CI$|PORT$)/;
  const files = fs
    .readdirSync("src", { recursive: true, encoding: "utf8" })
    .filter((name) => /\.tsx?$/.test(name));
  const names = new Set(
    files.flatMap((name) =>
      [...fs.readFileSync(`src/${name}`, "utf8").matchAll(/\benv\.([A-Z][A-Z0-9_]+)/g)].map(
        (found) => found[1],
      ),
    ),
  );
  assert.ok(names.size > 50);
  for (const name of names) {
    if (stays.test(name)) continue;
    assert.deepEqual(movedSettings({ [name]: "x" }), { [name]: "x" }, name);
  }
});

test("the server gives Next its own keys, the same after every restart", () => {
  const built = fs.mkdtempSync(path.join(os.tmpdir(), "next-keys-"));
  fs.mkdirSync(path.join(built, "server"));
  const manifest = path.join(built, "prerender-manifest.json");
  fs.writeFileSync(manifest, JSON.stringify({ version: 4, preview: {} }));
  const keysFor = (secret?: string) => {
    giveNextItsKeys(built, secret);
    const { version, preview } = JSON.parse(fs.readFileSync(manifest, "utf8"));
    const props = JSON.parse(
      fs.readFileSync(path.join(built, "server", "preview-props.json"), "utf8"),
    );
    assert.equal(version, 4);
    assert.deepEqual(props, preview);
    assert.match(preview.previewModeId, /^[0-9a-f]{32}$/);
    assert.match(preview.previewModeSigningKey, /^[0-9a-f]{64}$/);
    assert.match(preview.previewModeEncryptionKey, /^[0-9a-f]{64}$/);
    return preview.previewModeId;
  };
  assert.equal(keysFor("one"), keysFor("one"));
  assert.notEqual(keysFor("one"), keysFor("two"));
  assert.notEqual(keysFor(), keysFor());
  fs.rmSync(built, { recursive: true });
});

test("indexes come across, except those that only make PostgreSQL faster", () => {
  assert.equal(
    toSqliteIndex(
      "Order",
      'CREATE UNIQUE INDEX "Order_ozowTxnId_key" ON public."Order" USING btree ("ozowTxnId")',
    ),
    'CREATE UNIQUE INDEX IF NOT EXISTS "Order_ozowTxnId_key" ON "Order" ("ozowTxnId")',
  );
  const search = `CREATE INDEX product_search_tsv_idx ON public."Product" USING gin (to_tsvector('simple'::regconfig, name))`;
  assert.equal(toSqliteIndex("Product", search), null);
  const rule = `CREATE UNIQUE INDEX one ON public."User" USING btree (lower(email))`;
  assert.throws(() => toSqliteIndex("User", rule), /Cannot copy this rule/);
});
