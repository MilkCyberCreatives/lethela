import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  ManagedStoreSchema,
  canIssueOwnerSetupLink,
  ownerSetupWhatsAppLink,
  storeSlug,
  weekHours,
} from "../src/lib/managed-stores";
import { passwordResetFingerprint, readPasswordResetToken } from "../src/lib/password-reset";
import { buildOwnerSetupLink } from "../src/server/owner-setup-link";

const store = { storeName: "Test Kitchen", email: "Owner@Example.com", phone: "082 123 4567" };

test("a store can be set up with only a name, email and WhatsApp number", () => {
  const parsed = ManagedStoreSchema.parse(store);
  assert.equal(parsed.email, "owner@example.com");
  assert.deepEqual(weekHours(parsed), []);
  assert.deepEqual(parsed.items, []);
});

test("bad hours, prices and phone numbers are refused", () => {
  const bad = (change: object) => !ManagedStoreSchema.safeParse({ ...store, ...change }).success;
  assert.ok(bad({ openDays: [1], openMin: 600, closeMin: 540 }));
  assert.ok(bad({ items: [{ name: "Burger", priceCents: 0 }] }));
  assert.ok(bad({ phone: "123" }));
  assert.ok(bad({ email: "nope" }));
});

test("opening hours cover the whole week, with unticked days closed", () => {
  const hours = weekHours({ openDays: [1, 2], openMin: 540, closeMin: 1080 });
  assert.equal(hours.length, 7);
  assert.deepEqual(
    hours.filter((hour) => !hour.closed).map((hour) => hour.day),
    [1, 2],
  );
});

test("store web addresses are readable", () => {
  assert.equal(storeSlug("Chef King Creationss"), "chef-king-creationss");
  assert.equal(storeSlug("  Mama's Café! "), "mama-s-cafe");
  assert.equal(storeSlug("!!!"), "store");
});

test("a setup link is only for a store owner who has never been able to sign in", () => {
  const owner = { role: "VENDOR", passwordHash: null, accounts: [] };
  assert.equal(canIssueOwnerSetupLink(owner), true);
  assert.equal(canIssueOwnerSetupLink(null), false);
  assert.equal(canIssueOwnerSetupLink({ ...owner, passwordHash: "hash" }), false);
  assert.equal(canIssueOwnerSetupLink({ ...owner, accounts: [{}] }), false);
  assert.equal(canIssueOwnerSetupLink({ ...owner, role: "OWNER" }), false);
  assert.equal(canIssueOwnerSetupLink({ ...owner, role: "CUSTOMER" }), false);
});

test("the setup link stops working once a password is chosen", () => {
  process.env.PASSWORD_RESET_SECRET = "test-reset-secret";
  const link = buildOwnerSetupLink({
    origin: "https://www.lethela.co.za",
    owner: { id: "u1", email: "owner@example.com", name: "Sam" },
    store: { name: "Test Kitchen", phone: "0821234567" },
  });
  const url = new URL(link.setupUrl);
  assert.equal(url.pathname, "/reset-password");
  const payload = readPasswordResetToken(url.searchParams.get("token") || "");
  assert.ok(payload);
  assert.equal(payload.sub, "u1");
  assert.notEqual(payload.pw, passwordResetFingerprint("$2a$12$chosen"));
  const sevenDays = 7 * 24 * 60 * 60 * 1000;
  assert.ok(Math.abs(payload.exp - Date.now() - sevenDays) < 60_000);
  assert.ok(link.whatsappUrl?.startsWith("https://wa.me/27821234567?text="));
  assert.equal(ownerSetupWhatsAppLink("", "hi"), null);
});

test("both routes need an admin who may approve stores, and never set a password", () => {
  for (const path of [
    "src/app/api/admin/vendors/create/route.ts",
    "src/app/api/admin/vendors/[id]/setup-link/route.ts",
  ]) {
    const source = fs.readFileSync(path, "utf8");
    assert.match(source, /requireAdminRequest\(req, "vendors:approve"\)/);
    assert.doesNotMatch(source, /data: \{[^}]*passwordHash/);
  }
});
