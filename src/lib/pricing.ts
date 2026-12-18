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

// Customer prices (owner decision, 18 Dec 2026): no service fee and no small-order fee.
// Lethela earns from a markup built into each item's price. Stores set their own price and
// receive it in full; commission stays at 0%. The markup also has to pay the payment
// provider's fee, which is charged on the whole amount, delivery and tips included.
// Markup: 8% on the store's price, rounded up to the next 50c.
export const PRICE_MARKUP_BPS = 800;
export const PRICE_ROUNDING_CENTS = 50;
// Orders need at least R50 of items, so a rider's trip is worth making.
export const MIN_ORDER_CENTS = 5000;

export const CUSTOMER_PRICE_WORDING =
  "Customers see the store's price plus 8%, rounded up to the next 50c. There is no service fee and no small-order fee, and orders need at least R50 of items. Stores receive their full prices.";
// Figure-free wording for public pages, the cart and checkout.
export const PUBLIC_PRICE_WORDING =
  "Prices on Lethela include our service. There are no extra fees: you pay for your items, the delivery fee and any tip.";

/** The price a customer pays on Lethela for an item the store sells at storePriceCents. */
export function customerPriceCents(storePriceCents: number) {
  const store = Math.max(0, Math.round(Number(storePriceCents) || 0));
  if (store === 0) return 0;
  const step = PRICE_ROUNDING_CENTS * 10_000;
  return Math.ceil((store * (10_000 + PRICE_MARKUP_BPS)) / step) * PRICE_ROUNDING_CENTS;
}

/** The same record with priceCents changed from the store's price to the customer price. */
export function withCustomerPrice<T extends { priceCents: number }>(item: T): T {
  return { ...item, priceCents: customerPriceCents(item.priceCents) };
}

/** How much more is needed to reach the minimum order; 0 once it is reached. */
export function minimumOrderShortfallCents(subtotalCents: number) {
  const subtotal = Math.max(0, Math.round(Number(subtotalCents) || 0));
  if (subtotal === 0) return 0;
  return Math.max(0, MIN_ORDER_CENTS - subtotal);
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
