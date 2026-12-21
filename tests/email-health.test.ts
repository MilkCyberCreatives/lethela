import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { checkSenderDomain, describeResendFailure, senderDomain } from "../src/lib/email-health";

test("sender domain is read from plain and named addresses", () => {
  assert.equal(senderDomain("Lethela <hello@Lethela.co.za>"), "lethela.co.za");
  assert.equal(senderDomain("hello@lethela.co.za"), "lethela.co.za");
  assert.equal(senderDomain(""), "");
  assert.equal(senderDomain("not-an-address"), "");
});

test("a published Resend DKIM key passes", async () => {
  const result = await checkSenderDomain("Lethela <hello@lethela.co.za>", {
    resolver: async (name) => {
      assert.equal(name, "resend._domainkey.lethela.co.za");
      return [["p=MIGfMA0GCSq", "GSIb3DQEB"]];
    },
  });
  assert.equal(result.dkimPublished, true);
});

test("a missing DKIM record fails with a fix-it message", async () => {
  const result = await checkSenderDomain("hello@lethela.co.za", {
    resolver: async () => {
      throw Object.assign(new Error("queryTxt ENOTFOUND"), { code: "ENOTFOUND" });
    },
  });
  assert.equal(result.dkimPublished, false);
  assert.match(result.detail, /verify lethela\.co\.za in Resend/);
});

test("a slow DNS answer times out instead of hanging the readiness check", async () => {
  const result = await checkSenderDomain("hello@lethela.co.za", {
    resolver: () => new Promise(() => {}),
    timeoutMs: 20,
  });
  assert.equal(result.dkimPublished, false);
  assert.match(result.detail, /timed out/);
});

test("the resend.dev test sender is not treated as production-ready", async () => {
  const result = await checkSenderDomain("onboarding@resend.dev", {
    resolver: async () => [["p=abc"]],
  });
  assert.equal(result.dkimPublished, false);
});

test("Resend error bodies become a short log-safe reason", () => {
  const failure = describeResendFailure(
    403,
    JSON.stringify({
      statusCode: 403,
      name: "validation_error",
      message: "The lethela.co.za domain is not verified.",
    }),
  );
  assert.deepEqual(failure, {
    status: 403,
    name: "validation_error",
    message: "The lethela.co.za domain is not verified.",
  });
  assert.equal(describeResendFailure(500, "").name, "unknown_error");
});

test("sendEmail logs every Resend failure without logging recipient addresses", () => {
  const source = fs.readFileSync("src/lib/notification-channels.ts", "utf8");
  assert.match(source, /logError\("\[email\] Resend rejected the email\."/);
  assert.match(source, /logError\("\[email\] Resend could not be reached\."/);
  assert.match(source, /recipients: Array\.isArray\(to\) \? to\.length : 1/);
  assert.doesNotMatch(source, /logError\([^)]*\bto\b,/);
});

test("forgot-password logs send failures but keeps one answer for every email", () => {
  const source = fs.readFileSync("src/app/api/auth/forgot-password/route.ts", "utf8");
  assert.match(source, /logError\("\[forgot-password\] reset email failed"/);
  assert.doesNotMatch(source, /console\.error/);
});

test("launch readiness checks the sender domain's DNS, not just the settings", () => {
  const source = fs.readFileSync("src/app/api/ops/launch-readiness/route.ts", "utf8");
  assert.match(source, /"Email sender domain published"/);
  assert.match(source, /checkSenderDomain/);
});
