import test from "node:test";
import assert from "node:assert/strict";
import { geocodeSuburb } from "../src/lib/geo";

test("geocodeSuburb resolves known fallback areas", async () => {
  delete process.env.GOOGLE_MAPS_API_KEY;
  delete process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;

  const point = await geocodeSuburb("Midrand");
  assert.deepEqual(point, { lat: -25.9992, lng: 28.1263 });
});

test("geocodeSuburb returns null for unknown areas when every lookup is unavailable", async () => {
  delete process.env.GOOGLE_MAPS_API_KEY;
  delete process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  process.env.NOMINATIM_DISABLED = "true";

  try {
    const point = await geocodeSuburb("Some Unknown Area 987654");
    assert.equal(point, null);
  } finally {
    delete process.env.NOMINATIM_DISABLED;
  }
});

test("geocodeSuburb falls back to the free OpenStreetMap geocoder when no Google key is set", async () => {
  delete process.env.GOOGLE_MAPS_API_KEY;
  delete process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  delete process.env.NOMINATIM_DISABLED;

  const realFetch = globalThis.fetch;
  const calls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    return new Response(JSON.stringify([{ lat: "-25.9875", lon: "28.2039" }]), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;

  try {
    const point = await geocodeSuburb("17 Random Street, Some Unlisted Suburb");
    assert.deepEqual(point, { lat: -25.9875, lng: 28.2039 });
    assert.ok(
      calls.some((url) => url.includes("nominatim") && url.includes("/search")),
      "expected a Nominatim search request",
    );
  } finally {
    globalThis.fetch = realFetch;
  }
});

// 18 Dec 2026: "Ebony Park" resolved to Cape Town and priced a 1 290 km delivery.
test("the free geocoder only searches the delivery area and ignores places elsewhere", async () => {
  delete process.env.GOOGLE_MAPS_API_KEY;
  delete process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  delete process.env.NOMINATIM_DISABLED;

  const realFetch = globalThis.fetch;
  const calls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    calls.push(String(input));
    // A Cape Town answer, as the unbounded search gave.
    return new Response(JSON.stringify([{ lat: "-34.0452", lon: "18.5093" }]), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;

  try {
    const point = await geocodeSuburb("Ebony Park");
    assert.equal(point, null);
    const search = new URL(calls.find((url) => url.includes("/search")) || "http://x");
    assert.equal(search.searchParams.get("bounded"), "1");
    assert.ok(search.searchParams.get("viewbox"));
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("a same-name place inside Gauteng but outside the delivery zone is ignored", async () => {
  delete process.env.GOOGLE_MAPS_API_KEY;
  delete process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  delete process.env.NOMINATIM_DISABLED;
  const realFetch = globalThis.fetch;
  // Phomolong in Boksburg, which the first, wider box still accepted (47 km quote).
  globalThis.fetch = (async () =>
    new Response(JSON.stringify([{ lat: "-26.1761", lon: "28.2475" }]), {
      status: 200,
      headers: { "content-type": "application/json" },
    })) as typeof fetch;
  try {
    assert.equal(await geocodeSuburb("Phomolong"), null);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("checkout tells the customer at once when their area cannot be found", async () => {
  const { readFile } = await import("node:fs/promises");
  const checkout = await readFile(new URL("../src/app/checkout/page.tsx", import.meta.url), "utf8");
  assert.match(checkout, /json\.destinationResolved === false/);
  assert.match(checkout, /We could not find that area/);
});
