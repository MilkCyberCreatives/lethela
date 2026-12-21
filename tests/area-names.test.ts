import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { isUsableAreaName, knownAreaAt } from "../src/lib/geo";

test("ward and municipality names are not treated as place names", () => {
  assert.equal(isUsableAreaName("Johannesburg Ward 92"), false);
  assert.equal(isUsableAreaName("Ekurhuleni Ward 7"), false);
  assert.equal(isUsableAreaName("City of Ekurhuleni Metropolitan Municipality"), false);
  assert.equal(isUsableAreaName("Klipfontein View"), true);
  assert.equal(isUsableAreaName("Tembisa"), true);
  assert.equal(isUsableAreaName(""), false);
});

test("positions in Lethela's known areas get the area's own name", () => {
  assert.deepEqual(knownAreaAt({ lat: -25.9581, lng: 28.1452 }), {
    suburb: "Klipfontein View",
    city: "Midrand",
  });
  assert.deepEqual(knownAreaAt({ lat: -25.9965, lng: 28.2268 }), {
    suburb: "Tembisa",
    city: "Tembisa",
  });
  // Far from every known area: left to the map lookup.
  assert.equal(knownAreaAt({ lat: -33.92, lng: 18.42 }), null);
});

test("reverse geocoding checks known areas first and skips ward names", () => {
  const geo = fs.readFileSync("src/lib/geo.ts", "utf8");
  const reverse = geo.slice(geo.indexOf("export async function reverseGeocodePoint"));
  assert.ok(reverse.indexOf("knownAreaAt(point)") < reverse.indexOf("mapsApiKey()"));
  assert.match(geo, /\.find\(isUsableAreaName\)/);
});

test("the area picker keeps what the customer typed and old ward labels are dropped", () => {
  const picker = fs.readFileSync("src/components/LocationPicker.tsx", "utf8");
  assert.match(picker, /const suburbName = typed;/);
  assert.doesNotMatch(picker, /text-white\/70/);
  const preference = fs.readFileSync("src/lib/location-preference.ts", "utf8");
  assert.match(preference, /if \(WARD_NAME\.test\(label\)\) return null;/);
});
