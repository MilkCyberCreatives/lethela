import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ErrandQuoteSchema } from "@/lib/errand-checkout";
import { errandStatusProblem } from "@/lib/errand-orders";
import {
  ERRAND_MAX_CENTS,
  ERRAND_STAGES,
  errandHours,
  errandProblem,
  errandsOpenAt,
  errandTotals,
  errandTrackingStatus,
  isLiquorShop,
  parseErrand,
  pickupStore,
  publicErrand,
  restrictedGoods,
  riderHasShoppingMoney,
  riderHoldsCents,
  settleErrand,
  type Errand,
} from "@/lib/errands";
import { buildRiderAssignmentMessage, riderDropoff } from "@/lib/order-notifications";

const errand: Errand = {
  shopName: "Corner Supermarket",
  shopArea: "Klipfontein View",
  shopLat: -26.05,
  shopLng: 28.16,
  substitution: "CALL",
  budgetCents: 20_000,
  serviceFeeCents: 1_600,
  agreedAt: "2026-12-26T10:00:00.000Z",
};
const money = {
  riderId: "rider-1",
  method: "BANK" as const,
  reference: "EFT 1",
  amountCents: 20_000,
  sentAt: "2026-12-26T10:10:00.000Z",
  sentBy: "admin",
};
const purchase = {
  ...settleErrand(20_000, 15_000),
  slipPath: "private/rider-uploads/u1/slip.jpg",
  note: "",
  at: "2026-12-26T10:30:00.000Z",
  riderId: "rider-1",
};
const saved = (value: Errand) => JSON.stringify({ items: [], errand: value });

test("the customer pays the budget, fee, delivery and tip, and nothing else", () => {
  const totals = errandTotals({ budgetCents: 20_000, deliveryCents: 3_000, riderTipCents: 500 });
  assert.equal(totals.totalCents, 20_000 + totals.serviceFeeCents + 3_000 + 500);
  assert.ok(totals.serviceFeeCents >= 1_600);
});

test("unspent money and the fee on it go back to the customer", () => {
  const paid = errandTotals({ budgetCents: 20_000, deliveryCents: 0 });
  for (const spent of [1, 4_999, 15_050, 19_999, 20_000]) {
    const settled = settleErrand(20_000, spent);
    assert.ok(settled.refundCents >= 0);
    assert.equal(
      settled.spentCents + settled.serviceFeeCents + settled.refundCents,
      paid.totalCents,
    );
  }
  assert.equal(settleErrand(20_000, 20_000).refundCents, 0);
});

test("licensed and risky goods are refused, everyday goods are not", () => {
  for (const name of [
    "6 pack beer",
    "Castle Lite",
    "Box of cigarettes",
    "vape",
    "Panado",
    "R10 airtime",
    "Petrol 5L",
    "Bottle of wine",
  ]) {
    assert.ok(restrictedGoods(name), name);
  }
  for (const name of [
    "Ginger beer 2L",
    "Wine gums",
    "Brown bread 700g",
    "Rum and raisin ice cream",
    "White wine vinegar",
    "Virgin olive oil",
    "Baby formula",
  ]) {
    assert.equal(restrictedGoods(name), null, name);
  }
  assert.ok(isLiquorShop("Tops at Spar"));
  assert.ok(isLiquorShop("Joe's Tavern"));
  assert.equal(isLiquorShop("Spar"), false);
  assert.equal(isLiquorShop("Laptops & Phones"), false);
});

test("a request needs items, an allowed shop and a budget within the limits", () => {
  const request = {
    shopName: "Spar",
    lines: [{ name: "Milk 2L", qty: 1 }],
    budgetCents: 10_000,
  };
  assert.equal(errandProblem(request), null);
  assert.ok(errandProblem({ ...request, lines: [] }));
  assert.ok(errandProblem({ ...request, budgetCents: 100 }));
  assert.ok(errandProblem({ ...request, budgetCents: ERRAND_MAX_CENTS + 1 }));
  assert.ok(errandProblem({ ...request, shopName: "City Liquors" }));
  assert.ok(errandProblem({ ...request, notes: "and a pack of cigarettes" }));
  assert.equal(
    ErrandQuoteSchema.safeParse({
      ...request,
      shopArea: "Midrand",
      destinationSuburb: "Midrand",
      budgetCents: -1,
    }).success,
    false,
  );
});

test("riders shop in South African daytime hours", () => {
  assert.equal(errandsOpenAt(new Date("2026-12-26T05:59:00Z"), errandHours("")), false);
  assert.equal(errandsOpenAt(new Date("2026-12-26T06:00:00Z"), errandHours("")), true);
  assert.equal(errandsOpenAt(new Date("2026-12-26T16:00:00Z"), errandHours("")), false);
  assert.equal(errandsOpenAt(new Date("2026-12-26T22:30:00Z"), errandHours("0-24")), true);
  assert.deepEqual(errandHours("nonsense"), errandHours(""));
});

test("riders go to the shop the customer named, and store orders are untouched", () => {
  const store = { name: "Buy for me", address: null, latitude: null, longitude: null };
  assert.equal(pickupStore(store, saved(errand)).name, "Corner Supermarket");
  assert.equal(pickupStore(store, saved(errand)).latitude, -26.05);
  assert.equal(pickupStore(store, JSON.stringify({ items: [] })), store);
  assert.equal(parseErrand("not json"), null);
});

test("nobody shops without Lethela's money, and money out blocks a new rider", () => {
  assert.equal(riderHasShoppingMoney(errand, "rider-1"), false);
  assert.equal(riderHasShoppingMoney({ ...errand, money }, "rider-1"), true);
  assert.equal(riderHasShoppingMoney({ ...errand, money }, "rider-2"), false);
  assert.ok(errandStatusProblem(saved({ ...errand, money }), "PICKED_UP"));
  assert.ok(errandStatusProblem(saved({ ...errand, money }), "READY_FOR_PICKUP"));
  assert.equal(errandStatusProblem(saved(errand), "READY_FOR_PICKUP"), null);
  assert.equal(errandStatusProblem(saved({ ...errand, money, purchase }), "PICKED_UP"), null);
  assert.equal(errandStatusProblem(JSON.stringify({ items: [] }), "PICKED_UP"), null);
});

test("the change a rider owes Lethela is counted until it is handed back", () => {
  assert.equal(riderHoldsCents({ ...errand, money, purchase }), 5_000);
  assert.equal(riderHoldsCents({ ...errand, money: { ...money, method: "CARD" }, purchase }), 0);
  assert.equal(riderHoldsCents({ ...errand, money: { ...money, returnedAt: "x" }, purchase }), 0);
});

test("the customer never sees the slip's file path or who holds the money", () => {
  const view = JSON.stringify(publicErrand({ ...errand, money, purchase }));
  assert.doesNotMatch(view, /private\/|rider-1|EFT 1/);
  assert.match(view, /"hasSlip":true/);
});

test("every order status has buy-for-me tracking words", () => {
  for (const status of [
    "PENDING",
    "READY_FOR_PICKUP",
    "RIDER_ASSIGNED",
    "PICKED_UP",
    "ON_THE_WAY",
    "DELIVERED",
    "CANCELLED",
    "REFUNDED",
  ]) {
    assert.ok(ERRAND_STAGES[errandTrackingStatus(status)], status);
  }
});

test("a rider is told not to use their own money", () => {
  const message = buildRiderAssignmentMessage({
    orderRef: "LET-1",
    vendorName: "Corner Supermarket",
    pickupAddress: "Klipfontein View",
    dropoff: riderDropoff(JSON.stringify({ deliveryDetails: { standNumber: "Stand 45" } })),
    earnCents: 3_000,
    dashboardUrl: "https://example.test",
    isErrand: true,
  });
  assert.match(message, /Never use your own money/);
});

test("buy for me closes and opens with the rest of ordering", async () => {
  const route = await readFile("src/app/api/errands/create/route.ts", "utf8");
  const pause = route.indexOf("isOrderingPausedFor(session?.user?.role)");
  assert.ok(pause > 0 && pause < route.indexOf("prisma.order.upsert"));
  for (const file of [
    "src/components/Footer.tsx",
    "src/app/page.tsx",
    "src/app/search/page.tsx",
    "src/app/sitemap.ts",
  ]) {
    assert.match(await readFile(file, "utf8"), /isOrderingPaused\(\)/, file);
  }
  assert.match(
    await readFile("src/components/BuyForMeForm.tsx", "utf8"),
    /if \(isOrderingPausedFor\(role\)\) \{/,
  );
});
