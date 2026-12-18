// src/lib/pricing.ts
import { geocodeSuburb, routeDistance, type LatLng } from "@/lib/geo";

export const DEFAULT_DELIVERY_FEE_CENTS = 1000;
export const INCLUDED_DELIVERY_RADIUS_KM = 1;
export const DELIVERY_FEE_PER_KM_CENTS = 1000;
export const EXTRA_DELIVERY_FEE_PER_KM_CENTS = DELIVERY_FEE_PER_KM_CENTS;
export const MAX_LAUNCH_DELIVERY_DISTANCE_KM = 10;
// Lethela's pricing structure is for signed-in users only. Use this wording on the
// signed-in Pricing page and dashboards, never on pages that anyone can open.
export const DELIVERY_PRICING_WORDING =
  "Lethela delivery is R10 per road kilometre with a R10 minimum. The full delivery fee goes to the rider.";
// Figure-free wording for public pages, the cart and checkout.
export const PUBLIC_DELIVERY_WORDING =
  "Delivery is worked out from the road distance between the shop and you, and you see the exact fee before you pay. The full delivery fee goes to the rider.";

// Customer fees (owner decision, 18 Dec 2026): stores keep their full prices and Lethela earns
// from a small fee the customer sees before paying. Commission stays at 0%.
// Service fee: 5% of the item total, at least R5 and at most R20.
export const SERVICE_FEE_BPS = 500;
export const SERVICE_FEE_MIN_CENTS = 500;
export const SERVICE_FEE_MAX_CENTS = 2000;
// Small-order fee: R5 extra when the item total is under R50.
export const SMALL_ORDER_THRESHOLD_CENTS = 5000;
export const SMALL_ORDER_FEE_CENTS = 500;

export const CUSTOMER_FEES_WORDING =
  "Lethela adds a service fee of 5% of the item total (at least R5, at most R20), plus R5 on orders under R50. Stores receive their full prices.";
// Figure-free wording for the cart and checkout.
export const PUBLIC_SERVICE_FEE_WORDING =
  "The service fee keeps Lethela running. Stores receive their full prices, and riders keep the full delivery fee and tips.";

export function customerFees(subtotalCents: number) {
  const subtotal = Math.max(0, Math.round(Number(subtotalCents) || 0));
  if (subtotal === 0) return { serviceFeeCents: 0, smallOrderFeeCents: 0, totalFeeCents: 0 };
  const serviceFeeCents = Math.min(
    SERVICE_FEE_MAX_CENTS,
    Math.max(SERVICE_FEE_MIN_CENTS, Math.round((subtotal * SERVICE_FEE_BPS) / 10_000)),
  );
  const smallOrderFeeCents = subtotal < SMALL_ORDER_THRESHOLD_CENTS ? SMALL_ORDER_FEE_CENTS : 0;
  return {
    serviceFeeCents,
    smallOrderFeeCents,
    totalFeeCents: serviceFeeCents + smallOrderFeeCents,
  };
}

export const DELIVERY_FEE_TIERS = [
  { maxKm: 1, feeCents: 1000, label: "0-1 km" },
  { maxKm: 2, feeCents: 2000, label: "2 km" },
  { maxKm: 3, feeCents: 3000, label: "3 km" },
  { maxKm: 4, feeCents: 4000, label: "4 km" },
  { maxKm: 5, feeCents: 5000, label: "5 km" },
  { maxKm: 6, feeCents: 6000, label: "6 km" },
  { maxKm: 8, feeCents: 8000, label: "8 km" },
  { maxKm: 10, feeCents: 10000, label: "10 km" },
] as const;

type DeliveryVendorLocation = {
  latitude?: number | null;
  longitude?: number | null;
  address?: string | null;
  suburb?: string | null;
  city?: string | null;
};

function vendorAddressQuery(vendor: DeliveryVendorLocation) {
  return [vendor.address, vendor.suburb, vendor.city].filter(Boolean).join(", ");
}

async function resolveVendorPoint(vendor: DeliveryVendorLocation): Promise<LatLng | null> {
  if (typeof vendor.latitude === "number" && typeof vendor.longitude === "number") {
    return { lat: vendor.latitude, lng: vendor.longitude };
  }

  const query = vendorAddressQuery(vendor);
  if (!query) return null;
  return geocodeSuburb(query);
}

export function deliveryFeeCents(distanceKm?: number | null): number {
  if (typeof distanceKm !== "number" || !Number.isFinite(distanceKm) || distanceKm <= 0) {
    return DEFAULT_DELIVERY_FEE_CENTS;
  }

  return Math.max(DEFAULT_DELIVERY_FEE_CENTS, Math.ceil(distanceKm * DELIVERY_FEE_PER_KM_CENTS));
}

export function needsManualDeliveryQuote(distanceKm?: number | null): boolean {
  return typeof distanceKm === "number" && distanceKm > MAX_LAUNCH_DELIVERY_DISTANCE_KM;
}

export function deliveryFeeZAR(distanceKm?: number | null): number {
  return deliveryFeeCents(distanceKm) / 100;
}

export async function quoteDelivery({
  vendor,
  destinationSuburb,
  destinationPoint: explicitDestinationPoint,
}: {
  vendor: DeliveryVendorLocation;
  destinationSuburb?: string | null;
  destinationPoint?: LatLng | null;
  baseFeeCents?: number | null;
}) {
  const destinationQuery = destinationSuburb?.trim() || "";
  const [originPoint, destinationPoint] = await Promise.all([
    resolveVendorPoint(vendor),
    explicitDestinationPoint
      ? Promise.resolve(explicitDestinationPoint)
      : destinationQuery
        ? geocodeSuburb(destinationQuery)
        : Promise.resolve(null),
  ]);

  const route =
    originPoint && destinationPoint ? await routeDistance(originPoint, destinationPoint) : null;
  const distanceKm = route?.distanceKm ?? null;

  return {
    originResolved: Boolean(originPoint),
    destinationResolved: Boolean(destinationPoint),
    locationResolved: Boolean(originPoint && destinationPoint),
    baseFeeCents: DEFAULT_DELIVERY_FEE_CENTS,
    deliveryCents: deliveryFeeCents(distanceKm),
    distanceKm,
    distanceSource: route?.source ?? null,
    durationMin: route?.durationMin ?? null,
    manualQuoteRequired: needsManualDeliveryQuote(distanceKm),
    maxLaunchDistanceKm: MAX_LAUNCH_DELIVERY_DISTANCE_KM,
    includedRadiusKm: INCLUDED_DELIVERY_RADIUS_KM,
    extraPerKmCents: DELIVERY_FEE_PER_KM_CENTS,
  };
}

export function etaMinutes(distanceKm?: number | null, baseKitchenMin = 15) {
  const dist = distanceKm ?? 3;
  const travel = Math.round(dist * 4.5);
  const hour = new Date().getHours();
  const rush = hour >= 18 && hour <= 20 ? 1.25 : hour >= 12 && hour <= 13 ? 1.15 : 1;
  return Math.max(12, Math.round((baseKitchenMin + travel) * rush));
}
