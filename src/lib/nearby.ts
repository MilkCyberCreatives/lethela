// Sorting shops by how far they are from the customer. Pure, so it runs in the browser
// (the home page is cached and the same for everyone) and in tests.

export type Point = { lat: number; lng: number };

// Straight-line distance understates road distance. Checkout uses the same factor when the
// road route is unavailable (see ROAD_DISTANCE_FALLBACK_MULTIPLIER in geo.ts).
export const ROAD_FACTOR = 1.25;

export function straightLineKm(a: Point, b: Point) {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function roadKmEstimate(a: Point, b: Point) {
  return straightLineKm(a, b) * ROAD_FACTOR;
}

type Located = { lat?: number | null; lng?: number | null };

export type RankedShop<T> = { shop: T; km: number | null };

/**
 * Shops within reach of the customer, nearest first. Shops without a map position cannot be
 * measured, so they stay (after the measured ones) rather than disappearing.
 */
export function rankShopsByDistance<T extends Located>(
  shops: T[],
  customer: Point | null,
  maxKm: number,
): { inReach: RankedShop<T>[]; outOfReach: number } {
  if (!customer) return { inReach: shops.map((shop) => ({ shop, km: null })), outOfReach: 0 };

  const measured: RankedShop<T>[] = [];
  const unmeasured: RankedShop<T>[] = [];
  let outOfReach = 0;
  for (const shop of shops) {
    if (typeof shop.lat !== "number" || typeof shop.lng !== "number") {
      unmeasured.push({ shop, km: null });
      continue;
    }
    const km = roadKmEstimate(customer, { lat: shop.lat, lng: shop.lng });
    if (km > maxKm) outOfReach += 1;
    else measured.push({ shop, km });
  }
  measured.sort((a, b) => (a.km ?? 0) - (b.km ?? 0));
  return { inReach: [...measured, ...unmeasured], outOfReach };
}

/** "350 m" under one kilometre, then "1.4 km", then whole kilometres from 10. */
export function formatDistance(km: number) {
  if (km < 1) return `${Math.max(50, Math.round((km * 1000) / 50) * 50)} m`;
  if (km < 10) return `${km.toFixed(1)} km`;
  return `${Math.round(km)} km`;
}
