import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "../src/lib/db";
import {
  notifyRiderOfOffer,
  notifyVendorOfPaidOrder,
  remindRiderOfPickup,
  remindStoreOfPaidOrder,
  storeAlertEmail,
} from "../src/lib/order-notifications";

const TWILIO = ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_WHATSAPP_FROM"];

/** Runs an alert with no Twilio and a stand-in database and mail server. */
async function alertsSentBy(run: () => Promise<unknown>) {
  const order = {
    id: "o1",
    publicId: "LET-1",
    ozowReference: null,
    itemsJson: JSON.stringify({
      items: [{ name: "Milk", qty: 1, priceCents: 2000 }],
      deliveryDetails: { customerName: "Naledi", destinationSuburb: "Klipfontein View" },
    }),
    totalCents: 6000,
    deliveryFeeCents: 1000,
    riderTipCents: 0,
    riderPayoutCents: 1000,
    vendorPayoutCents: 5000,
    paymentStatus: "PAID",
    userId: null,
    vendor: {
      id: "v1",
      name: "Spaza One",
      email: "spaza@example.com",
      phone: "0710000000",
      ownerId: "u1",
      address: "1 Main Rd",
      suburb: "Klipfontein View",
      city: "Ekurhuleni",
      members: [],
    },
  };
  const claims = new Set<string>();
  const bells: string[] = [];
  const db = prisma as unknown as Record<string, unknown>;
  const stubs: Record<string, unknown> = {
    order: { findUnique: async () => order },
    riderApplication: {
      findUnique: async () => ({ email: "rider@example.com", phone: "0720000000", userId: "u2" }),
    },
    vendor: { findMany: async () => [] },
    pushSubscription: { findMany: async () => [] },
    notification: {
      create: async ({ data }: { data: { type: string } }) => bells.push(data.type),
      createMany: async ({ data }: { data: { type: string }[] }) => bells.push(data[0].type),
    },
    $executeRawUnsafe: async (sql: string, id?: string) => {
      if (!sql.includes("INSERT")) return 0;
      if (claims.has(id!)) return 0;
      claims.add(id!);
      return 1;
    },
  };
  const realDb = Object.fromEntries(Object.keys(stubs).map((key) => [key, db[key]]));
  const realFetch = globalThis.fetch;
  const realEnv = { ...process.env };
  const emails: { to: string; subject: string; text: string }[] = [];
  Object.assign(db, stubs);
  for (const key of TWILIO) delete process.env[key];
  process.env.RESEND_API_KEY = "test";
  process.env.ADMIN_NOTIFICATION_EMAIL_FROM = "Lethela <hello@example.com>";
  globalThis.fetch = (async (_url: unknown, init?: { body?: string }) => {
    emails.push(JSON.parse(init?.body || "{}"));
    return new Response("{}", { status: 200 });
  }) as typeof fetch;
  try {
    await run();
  } finally {
    globalThis.fetch = realFetch;
    process.env = realEnv;
    Object.assign(db, realDb);
  }
  return { emails, bells };
}

test("a store gets a new order by email and bell without WhatsApp, and only once", async () => {
  const { emails, bells } = await alertsSentBy(async () => {
    await notifyVendorOfPaidOrder("o1");
    await notifyVendorOfPaidOrder("o1");
  });
  assert.equal(emails.length, 1);
  assert.equal(emails[0].to, "spaza@example.com");
  assert.equal(emails[0].subject, "New paid order: LET-1");
  assert.match(emails[0].text, /1 x Milk/);
  assert.deepEqual(bells, ["order-new"]);
});

test("reminders and delivery requests reach stores and riders by email without WhatsApp", async () => {
  const { emails } = await alertsSentBy(async () => {
    await remindStoreOfPaidOrder("o1");
    await remindRiderOfPickup("o1", "r1");
    await notifyRiderOfOffer("o1", "r1", 1.2);
  });
  assert.deepEqual(
    emails.map((email) => [email.to, email.subject]),
    [
      ["spaza@example.com", "Order waiting for you: LET-1"],
      ["rider@example.com", "Delivery waiting for you: LET-1"],
      ["rider@example.com", "Delivery request near you: LET-1"],
    ],
  );
  // The customer's name only goes to the rider who accepts.
  assert.doesNotMatch(emails[2].text, /Naledi/);
});

test("a store without its own address is emailed at its team's", () => {
  const members = [{ user: { email: "owner@example.com" } }];
  assert.equal(storeAlertEmail({ email: null, members }), "owner@example.com");
  assert.equal(storeAlertEmail({ email: null, members: [] }), "");
});
