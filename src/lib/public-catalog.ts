import type { Vendor } from "@/types";
import { isPublicReadyVendor } from "@/lib/vendor-readiness";
import { knownAreaPoint } from "@/lib/geo";
import { isStoreOpenNow, type StoreHour } from "@/lib/store-availability";

type PublicVendorSource = {
  id: string;
  name: string;
  slug: string;
  rating?: number | null;
  cuisine?: unknown;
  halaal?: boolean | null;
  image?: string | null;
  coverImage?: string | null;
  etaMins?: number | null;
  deliveryFee?: number | null;
  status?: string | null;
  isActive?: boolean | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  suburb?: string | null;
  city?: string | null;
  province?: string | null;
  municipality?: string | null;
  township?: string | null;
  sectionArea?: string | null;
  storeType?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  kycIdUrl?: string | null;
  kycProofUrl?: string | null;
  bankName?: string | null;
  bankAccountName?: string | null;
  bankAccountNumber?: string | null;
  bankBranchCode?: string | null;
  hasBanking?: boolean | null;
  hasKycDocuments?: boolean | null;
  temporaryClosed?: boolean | null;
  hours?: StoreHour[] | null;
  liquorLicenceUrl?: string | null;
  liquorLicenceExpiry?: Date | string | null;
  liquorVerificationStatus?: string | null;
  _count?: { products?: number; items?: number; hours?: number };
  products?: Array<{ isAlcohol?: boolean | null }>;
  reviews?: Array<{ rating?: number | null }>;
};

type PublicProductVendorSource = Partial<PublicVendorSource> & {
  name?: string | null;
  slug?: string | null;
};

type PublicProductSource = {
  id?: string | null;
  name: string;
  status?: string | null;
  inStock?: boolean | null;
  isAlcohol?: boolean | null;
  vendor?: PublicProductVendorSource | null;
  vendorName?: string | null;
  vendorSlug?: string | null;
};

const HIDDEN_PUBLIC_VENDOR_TERMS = ["milk cyber creatives", "milk-cyber-creatives", "leadvault"];

export function isPublicCatalogVendor(source: Pick<PublicVendorSource, "name" | "slug">) {
  const name = source.name.trim().toLowerCase();
  const slug = source.slug.trim().toLowerCase();

  if (name.startsWith("demo ") || slug.startsWith("demo-")) return false;
  return !HIDDEN_PUBLIC_VENDOR_TERMS.some((term) => name.includes(term) || slug.includes(term));
}

export function isPublicMarketplaceVendor(source: PublicVendorSource) {
  if (!isPublicCatalogVendor(source)) return false;
  return isPublicReadyVendor({
    ...source,
    productCount: source._count?.products ?? source.products?.length ?? 0,
    menuItemCount: source._count?.items ?? 0,
    operatingHoursCount: source._count?.hours ?? 0,
  });
}

export function isPublicCatalogProduct(source: PublicProductSource) {
  const id = String(source.id ?? "")
    .trim()
    .toLowerCase();
  const name = source.name.trim().toLowerCase();
  const vendorName = source.vendor?.name ?? source.vendorName ?? "";
  const vendorSlug = source.vendor?.slug ?? source.vendorSlug ?? "";

  if (source.status && source.status !== "APPROVED") return false;
  if (id.startsWith("demo-") || name.startsWith("demo ")) return false;
  return isPublicCatalogVendor({ name: vendorName, slug: vendorSlug });
}

export function isPublicMarketplaceProduct(source: PublicProductSource) {
  if (!isPublicCatalogProduct(source) || source.inStock === false) return false;
  if (
    !source.vendor?.id ||
    !source.vendor.name ||
    !source.vendor.slug ||
    source.vendor.temporaryClosed
  ) {
    return false;
  }
  if (!isPublicMarketplaceVendor(source.vendor as PublicVendorSource)) return false;
  if (!source.isAlcohol) return true;

  const expiryValue = source.vendor.liquorLicenceExpiry;
  const expiry =
    expiryValue instanceof Date ? expiryValue : expiryValue ? new Date(expiryValue) : null;
  return Boolean(
    source.vendor.liquorVerificationStatus === "APPROVED" &&
      source.vendor.liquorLicenceUrl &&
      expiry &&
      Number.isFinite(expiry.getTime()) &&
      expiry.getTime() > Date.now(),
  );
}

export function parseCuisineList(value: unknown) {
  if (Array.isArray(value)) {
    return value.filter(
      (item): item is string => typeof item === "string" && item.trim().length > 0,
    );
  }

  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value || "[]");
      return Array.isArray(parsed)
        ? parsed.filter(
            (item): item is string => typeof item === "string" && item.trim().length > 0,
          )
        : [];
    } catch {
      return [];
    }
  }

  return [];
}

export function getPublicVendorImage(image: string | null | undefined, hasAlcohol: boolean) {
  const trimmed = typeof image === "string" ? image.trim() : "";
  if (trimmed) return trimmed;
  return hasAlcohol ? "/vendors/vegan.jpg" : "/vendors/grill.jpg";
}

export function getPublicVendorBadge(source: Pick<PublicVendorSource, "halaal">) {
  if (source.halaal) return "Halaal";
  return null;
}

export function getPublicVendorEta(baseEtaMin: number | null | undefined) {
  const start = Math.max(12, Math.round(baseEtaMin ?? 20));
  return `${start}-${start + 5} min`;
}

export function buildPublicVendorCard(
  source: PublicVendorSource & { distanceKm?: number | null; baseEtaMin?: number | null },
): Vendor {
  const hasAlcohol = (source.products ?? []).some((product) => Boolean(product.isAlcohol));
  const cuisines = parseCuisineList(source.cuisine);
  const baseEtaMin = source.baseEtaMin ?? source.etaMins ?? null;
  const reviewValues = (source.reviews ?? [])
    .map((review) => Number(review.rating))
    .filter((rating) => Number.isFinite(rating));
  const averageRating =
    reviewValues.length > 0
      ? Number(
          (reviewValues.reduce((sum, rating) => sum + rating, 0) / reviewValues.length).toFixed(1),
        )
      : null;

  return {
    id: source.id,
    name: source.name,
    slug: source.slug,
    // image is the store's logo; coverImage is its cover photo. A logo stretched across the
    // card looked broken, and a stock photo misled (a tavern shown as grilled chicken).
    cover: getPublicVendorImage(source.coverImage, hasAlcohol),
    hasCover: Boolean(source.coverImage?.trim()),
    logo: source.image?.trim() || null,
    badge: getPublicVendorBadge(source),
    rating: averageRating,
    reviewCount: reviewValues.length,
    deliveryFeeCents: DEFAULT_CARD_DELIVERY_FEE_CENTS,
    cuisines,
    area: source.township || source.suburb || source.city || null,
    storeType: source.storeType || null,
    // With trading hours the card can say Closed. Callers without them keep showing Open.
    ...(source.hours
      ? {
          hours: source.hours,
          temporaryClosed: Boolean(source.temporaryClosed),
          isOpen: isStoreOpenNow(source.hours, {
            temporaryClosed: Boolean(source.temporaryClosed),
          }),
        }
      : { isOpen: true }),
    eta: getPublicVendorEta(baseEtaMin),
    distanceKm: source.distanceKm ?? undefined,
    baseEtaMin: baseEtaMin ?? undefined,
    // About 10 m of precision is plenty to sort shops; the full address is on the store page.
    ...storeCoordinates(source),
  };
}

const DEFAULT_CARD_DELIVERY_FEE_CENTS = 1000;

function storeCoordinates(source: PublicVendorSource) {
  const lat = roundCoordinate(source.latitude);
  const lng = roundCoordinate(source.longitude);
  if (lat !== null && lng !== null) return { lat, lng, locationIsApproximate: false };
  const area = knownAreaPoint(source.township, source.suburb, source.sectionArea);
  return area
    ? { lat: area.lat, lng: area.lng, locationIsApproximate: true }
    : { lat: null, lng: null, locationIsApproximate: false };
}

function roundCoordinate(value: number | null | undefined) {
  return typeof value === "number" && Number.isFinite(value) && value !== 0
    ? Math.round(value * 10_000) / 10_000
    : null;
}

/** Products with a photo come first; otherwise the order is kept (newest change first). */
// Several sizes of one drink share the same photo. On a short rail that reads as the same
// item repeated, so keep the first product for each photo (products without one stay).
export function distinctPhotos<T extends { image?: string | null }>(items: T[]) {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (!item.image) return true;
    if (seen.has(item.image)) return false;
    seen.add(item.image);
    return true;
  });
}

export function photosFirst<T extends { image?: string | null }>(items: T[]) {
  return [...items.filter((item) => item.image), ...items.filter((item) => !item.image)];
}
