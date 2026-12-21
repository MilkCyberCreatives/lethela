import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { googleSignInErrorMessage, isGoogleEmailVerified } from "../src/lib/google-auth";

test("only a Google-verified email counts as verified", () => {
  assert.equal(isGoogleEmailVerified({ email_verified: true }), true);
  assert.equal(isGoogleEmailVerified({ email_verified: "true" }), true);
  assert.equal(isGoogleEmailVerified({ email_verified: false }), false);
  assert.equal(isGoogleEmailVerified({}), false);
  assert.equal(isGoogleEmailVerified(undefined), false);
});

test("Google sign-in errors get plain messages; unknown codes get none", () => {
  assert.match(googleSignInErrorMessage("OAuthAccountNotLinked") ?? "", /email and password/);
  assert.match(googleSignInErrorMessage("GoogleEmailNotVerified") ?? "", /not confirmed/);
  assert.equal(googleSignInErrorMessage("SomethingElse"), null);
  assert.equal(googleSignInErrorMessage(null), null);
});

test("account linking is only enabled together with the verified-email check", () => {
  const auth = readFileSync("src/auth.ts", "utf8");
  assert.match(auth, /allowDangerousEmailAccountLinking: true/);
  assert.match(
    auth,
    /account\?\.provider === "google" && !isGoogleEmailVerified\(profile\)\)\s*\{\s*return "\/signin\?error=GoogleEmailNotVerified";/,
  );
});
