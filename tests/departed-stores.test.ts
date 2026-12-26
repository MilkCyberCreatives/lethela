import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { DEPARTED_STORES, mailboxKey, phoneKey } from "../src/lib/departed-stores";

test("Klipfontein Tavern is on the list of stores Lethela never messages", () => {
  assert.ok(DEPARTED_STORES.some((store) => store.name === "Klipfontein Tavern"));
});

test("an address matches however it is typed", () => {
  const expected = mailboxKey("theowner@gmail.com");
  assert.equal(mailboxKey(" The.Owner+shop@GMAIL.com "), expected);
  assert.equal(mailboxKey("The Owner <the.owner@googlemail.com>"), expected);
  assert.notEqual(mailboxKey("the.owner@example.test"), mailboxKey("theowner@example.test"));
  assert.equal(mailboxKey("not an address"), "");
  assert.equal(mailboxKey(null), "");
});

test("a number matches with or without the country code", () => {
  assert.equal(phoneKey("072 123 4567"), phoneKey("whatsapp:+27721234567"));
  assert.equal(phoneKey("123"), "");
});

test("every email and WhatsApp is checked before it leaves", async () => {
  const source = await readFile("src/lib/notification-channels.ts", "utf8");
  assert.ok(
    source.indexOf("await withoutDepartedEmails(requested)") <
      source.indexOf('fetch("https://api.resend.com/emails"'),
  );
  assert.ok(
    source.indexOf("await withoutDepartedPhones(others)") < source.indexOf("api.twilio.com"),
  );
});
