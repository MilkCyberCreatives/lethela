import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { formatDistance, rankShopsByDistance, roadKmEstimate } from "../src/lib/nearby";

// Klipfontein View, Midrand, and points around it.
const customer = { lat: -26.0337, lng: 28.1556 };
const shops = [
  { id: "far", lat: -26.2485, lng: 27.854 }, // Soweto, about 40 km by road
  { id: "near", lat: -26.0345, lng: 28.1565 },
  { id: "mid", lat: -26.0, lng: 28.2 },
  { id: "unknown", lat: null, lng: null },
];

test("shops sort nearest first and out-of-reach shops drop out", () => {
  const { inReach, outOfReach } = rankShopsByDistance(shops, customer, 10);
  assert.deepEqual(
    inReach.map((entry) => entry.shop.id),
    ["near", "mid", "unknown"],
  );
  assert.equal(outOfReach, 1);
  assert.equal(inReach[2].km, null);
});

test("a shop placed only by its area still filters, but shows no distance", () => {
  const areaOnly = [{ id: "area", lat: -26.0345, lng: 28.1565, locationIsApproximate: true }];
  const near = rankShopsByDistance(areaOnly, customer, 10);
  assert.equal(near.inReach.length, 1);
  assert.equal(near.inReach[0].km, null);
  assert.ok((near.inReach[0].sortKm ?? 99) < 1);
  const soweto = rankShopsByDistance(areaOnly, { lat: -26.2485, lng: 27.854 }, 10);
  assert.equal(soweto.inReach.length, 0);
  assert.equal(soweto.outOfReach, 1);
});

test("without a customer location every shop stays, in the original order", () => {
  const { inReach, outOfReach } = rankShopsByDistance(shops, null, 10);
  assert.deepEqual(
    inReach.map((entry) => entry.shop.id),
    ["far", "near", "mid", "unknown"],
  );
  assert.equal(outOfReach, 0);
});

test("road estimate allows for roads not being straight", () => {
  const km = roadKmEstimate(customer, { lat: -26.0, lng: 28.2 });
  assert.ok(km > 5 && km < 9, `got ${km}`);
});

test("distances read naturally", () => {
  assert.equal(formatDistance(0.12), "100 m");
  assert.equal(formatDistance(0.01), "50 m");
  assert.equal(formatDistance(1.44), "1.4 km");
  assert.equal(formatDistance(12.6), "13 km");
});

test("the browser road factor matches checkout's fallback", () => {
  const geo = readFileSync("src/lib/geo.ts", "utf8");
  assert.match(geo, /ROAD_DISTANCE_FALLBACK_MULTIPLIER = 1\.25;/);
});

test("home page fits the shop list to the customer's location", () => {
  const page = readFileSync("src/app/page.tsx", "utf8");
  assert.match(
    page,
    /<DeliversHereGate vendors=\{vendors\} maxKm=\{MAX_LAUNCH_DELIVERY_DISTANCE_KM\}>/,
  );
  assert.match(
    page,
    /<NearbyStoreRail vendors=\{vendors\} maxKm=\{MAX_LAUNCH_DELIVERY_DISTANCE_KM\} \/>/,
  );
});

test("a store without a pin is placed at the centre of its known area", async () => {
  const { knownAreaPoint } = await import("../src/lib/geo");
  assert.deepEqual(knownAreaPoint(null, "Klipfontein View"), { lat: -25.9581, lng: 28.1452 });
  assert.equal(knownAreaPoint("Nowhere"), null);
});
