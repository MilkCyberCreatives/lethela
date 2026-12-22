import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { checkoutKeyFor } from "@/lib/checkout-key";
import { prepareGoogleSignIn } from "@/lib/google-account";
import { publicDeliveryDetails, publicOrderItems } from "@/lib/public-order";

test("customers never receive the store's own prices or the money split", () => {
  const details = publicDeliveryDetails({
    customerName: "Thandi",
    riderTipCents: 500,
    storeSubtotalCents: 4500,
    platformFeeCents: 400,
    vendorPayoutCents: 4500,
    riderPayoutCents: 1500,
    payoutNote: "internal",
  });
  assert.deepEqual(details, { customerName: "Thandi", riderTipCents: 500 });
  assert.deepEqual(
    publicOrderItems([{ itemId: "a", name: "Kota", priceCents: 4900, storePriceCents: 4500 }]),
    [{ itemId: "a", name: "Kota", priceCents: 4900 }],
  );
  assert.deepEqual(publicOrderItems(null), []);
});

test("pressing Pay again keeps the order; changing any detail starts a new one", () => {
  let next = 0;
  const createKey = () => `key-${++next}`;
  const first = checkoutKeyFor(null, { total: 100, landmark: "Tavern" }, createKey);
  const again = checkoutKeyFor(first, { total: 100, landmark: "Tavern" }, createKey);
  const moved = checkoutKeyFor(again, { total: 100, landmark: "School" }, createKey);
  assert.equal(again.key, first.key);
  assert.notEqual(moved.key, first.key);
});

test("an order that is already paid is never sent to Ozow again", () => {
  const route = readFileSync("src/app/api/payments/ozow/create/route.ts", "utf8");
  const paidCheck = route.indexOf('existingOrder.paymentStatus === "PAID"');
  assert.ok(paidCheck > 0);
  assert.ok(paidCheck < route.indexOf("buildOzowRedirectUrl({"));
});

test("live order updates use the private channel the customer listens on", () => {
  for (const file of ["src/app/api/vendors/orders/[id]/route.ts", "src/lib/rider-offers.ts"]) {
    const source = readFileSync(file, "utf8");
    assert.match(source, /getOrderRealtimeChannel\(order\.ozowReference \|\| order\.publicId\)/);
    assert.doesNotMatch(source, /`order-\$\{/);
  }
});

type Row = {
  id: string;
  email: string;
  passwordHash: string | null;
  emailVerifiedAt: Date | null;
  accounts: Array<{ id: string }>;
};

function fakeDb(rows: Row[]) {
  const updates: Array<{ where: { id: string }; data: Record<string, unknown> }> = [];
  const db = {
    user: {
      findFirst: async ({ where }: { where: { id?: string; email?: string } }) =>
        rows.find((row) => (where.id ? row.id === where.id : row.email === where.email)) ?? null,
      update: async (args: { where: { id: string }; data: Record<string, unknown> }) => {
        if (!rows.some((row) => row.id === args.where.id)) throw new Error("Record not found");
        updates.push(args);
        return args;
      },
    },
  };
  return { db: db as unknown as Parameters<typeof prepareGoogleSignIn>[0], updates };
}

const googleUser = { userId: "google-sub-1", email: "Thandi@Example.com", isOwner: false };

test("a first Google sign-in for a new customer does not fail", async () => {
  const { db, updates } = fakeDb([]);
  const result = await prepareGoogleSignIn(db, googleUser);
  assert.equal(result.existing, false);
  assert.equal(updates.length, 0);
});

test("linking Google drops a password set by someone who never confirmed the email", async () => {
  const base = { id: "u1", email: "thandi@example.com", passwordHash: "hash", accounts: [] };
  const unconfirmed = fakeDb([{ ...base, emailVerifiedAt: null }]);
  assert.equal((await prepareGoogleSignIn(unconfirmed.db, googleUser)).passwordCleared, true);
  assert.equal(unconfirmed.updates[0].where.id, "u1");
  assert.equal(unconfirmed.updates[0].data.passwordHash, null);
  assert.deepEqual(unconfirmed.updates[0].data.sessionVersion, { increment: 1 });

  const confirmed = fakeDb([{ ...base, emailVerifiedAt: new Date() }]);
  assert.equal((await prepareGoogleSignIn(confirmed.db, googleUser)).passwordCleared, false);
  assert.equal("passwordHash" in confirmed.updates[0].data, false);
});
