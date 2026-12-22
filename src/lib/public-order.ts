// What a customer may see of their own order. The saved order also holds the store's own prices
// and how the money is split; Lethela's pricing structure is not for customers, so those fields
// never leave the server through the tracking API.
const INTERNAL_DELIVERY_DETAIL_KEYS = new Set([
  "platformFeeCents",
  "vendorPayoutCents",
  "riderPayoutCents",
  "storeSubtotalCents",
  "payoutNote",
]);
const INTERNAL_ITEM_KEYS = new Set(["storePriceCents"]);

function withoutKeys(value: object, hidden: Set<string>) {
  return Object.fromEntries(Object.entries(value).filter(([key]) => !hidden.has(key)));
}

export function publicDeliveryDetails(details: unknown) {
  if (!details || typeof details !== "object" || Array.isArray(details)) return null;
  return withoutKeys(details, INTERNAL_DELIVERY_DETAIL_KEYS);
}

export function publicOrderItems(items: unknown) {
  if (!Array.isArray(items)) return [];
  return items
    .filter((item): item is object => Boolean(item) && typeof item === "object")
    .map((item) => withoutKeys(item, INTERNAL_ITEM_KEYS));
}
