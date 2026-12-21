import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { activeHeroPlacements, type HeroPlacement } from "../src/lib/hero-placements";

function booking(overrides: Partial<HeroPlacement>): HeroPlacement {
  return {
    id: "b1",
    slot: "main",
    vendorSlug: "vendor-1",
    vendorName: "Shop One",
    headline: "Weekend specials",
    image: "/ads/shop-one.webp",
    startsAt: "2027-01-01",
    endsAt: "2027-01-07",
    paymentRef: "OZOW-1",
    ...overrides,
  };
}

test("a booking shows from its first to its last day, South African time", () => {
  const list = [booking({})];
  // 31 Dec 22:30 UTC is already 1 Jan in South Africa.
  assert.equal(activeHeroPlacements(new Date("2026-12-31T22:30:00Z"), list).main.length, 1);
  assert.equal(activeHeroPlacements(new Date("2026-12-31T21:30:00Z"), list).main.length, 0);
  assert.equal(activeHeroPlacements(new Date("2027-01-07T21:00:00Z"), list).main.length, 1);
  assert.equal(activeHeroPlacements(new Date("2027-01-07T22:30:00Z"), list).main.length, 0);
});

test("only paid bookings show, and at most two side tiles", () => {
  const now = new Date("2027-01-03T10:00:00Z");
  const list = [
    booking({ id: "unpaid", paymentRef: " " }),
    booking({ id: "s1", slot: "side" }),
    booking({ id: "s2", slot: "side" }),
    booking({ id: "s3", slot: "side" }),
  ];
  const active = activeHeroPlacements(now, list);
  assert.equal(active.main.length, 0);
  assert.deepEqual(
    active.side.map((p) => p.id),
    ["s1", "s2"],
  );
});

test("paid cards are labelled Sponsored and Lethela's own cards are not", () => {
  const showcase = fs.readFileSync("src/components/HeroShowcase.tsx", "utf8");
  assert.match(showcase, /<SponsoredTag \/>/);
  const houseCard = showcase.slice(
    showcase.indexOf("function HouseCard"),
    showcase.indexOf("function Card("),
  );
  assert.doesNotMatch(houseCard, /SponsoredTag/);
  // Respect people who ask for less motion.
  assert.match(showcase, /prefers-reduced-motion: reduce/);
});

test("vendors are told about advertising at signup and in the dashboard", () => {
  assert.match(fs.readFileSync("src/app/vendors/register/page.tsx", "utf8"), /href="\/advertise"/);
  assert.match(fs.readFileSync("src/app/vendors/dashboard/page.tsx", "utf8"), /href="\/advertise"/);
});
