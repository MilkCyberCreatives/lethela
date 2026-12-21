// /src/types.ts
import type { StoreHour } from "@/lib/store-availability";

export type Vendor = {
  id: string;
  name: string;
  slug: string;
  cover: string;
  // The store's own cover photo was uploaded (otherwise cover is a stock fallback).
  hasCover?: boolean;
  // The store's logo, shown on its card. Null shows the store's initials instead.
  logo?: string | null;
  badge: string | null;
  rating: number | null;
  reviewCount?: number;
  deliveryFeeCents?: number;
  cuisines: string[];
  area?: string | null;
  storeType?: string | null;
  isOpen?: boolean;
  hours?: StoreHour[]; // lets the card say Open or Closed in the browser
  temporaryClosed?: boolean;
  eta: string; // display string
  distanceKm?: number; // for AI ETA/rerank
  // The store's map position, so the browser can sort shops by distance from the customer.
  lat?: number | null;
  lng?: number | null;
  baseEtaMin?: number; // vendor-prep baseline
};
