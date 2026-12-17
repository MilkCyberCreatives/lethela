import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { describeWhatsAppError } from "@/lib/whatsapp-errors";

test("Twilio's JSON error becomes code and message", () => {
  const raw = JSON.stringify({
    code: 63007,
    message: "Twilio could not find a Channel with the specified From address",
    more_info: "https://www.twilio.com/docs/errors/63007",
    status: 400,
  });
  assert.equal(
    describeWhatsAppError(raw),
    "Twilio 63007: Twilio could not find a Channel with the specified From address",
  );
});

test("phone numbers and email addresses are removed", () => {
  const raw = JSON.stringify({
    code: 21211,
    message: "The 'To' number whatsapp:+27 72 123 4567 is not valid; contact ops@example.test",
  });
  const text = describeWhatsAppError(raw);
  assert.doesNotMatch(text, /27 72|4567|ops@example/);
  assert.match(text, /\[number\]/);
  assert.match(text, /\[address\]/);
});

test("plain text errors are kept, trimmed and capped", () => {
  assert.equal(describeWhatsAppError("  Authenticate \n failed "), "Authenticate failed");
  assert.equal(describeWhatsAppError("x".repeat(300)).length, 160);
});

test("a refused WhatsApp message is recorded and shown in the live site check", async () => {
  const [channels, nudges, liveCheck] = await Promise.all(
    ["src/lib/notification-channels.ts", "src/lib/profile-nudges.ts", "scripts/live-check.mjs"].map(
      (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8"),
    ),
  );
  assert.match(channels, /recordWhatsAppError\(text \|\| `HTTP \$\{response\.status\}`\)/);
  assert.match(nudges, /adminWhatsAppSet: adminWhatsAppNumbers\(\)\.length > 0/);
  assert.match(nudges, /lastWhatsAppError,/);
  assert.match(liveCheck, /last WhatsApp error/);
});
