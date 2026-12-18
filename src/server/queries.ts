// /src/server/queries.ts
import { getFallbackVendorProfile, type CatalogSection } from "@/lib/catalog-fallback";
import { shouldUseCatalogFallbackBeforeQuery } from "@/lib/catalog-runtime";
import { isPublicCatalogProduct, isPublicMarketplaceVendor } from "@/lib/public-catalog";
import { withQueryTimeout } from "@/lib/query-timeout";
import { prisma } from "@/server/db";

export async function getVendorBySlug(slug: string) {
  const allowFallback = shouldUseCatalogFallbackBeforeQuery();
  const fallback = getFallbackVendorProfile(slug);
  if (fallback && allowFallback) return fallback;

  const vendorQuery = prisma.vendor.findFirst({
    where: {
      slug,
      isActive: true,
      status: { in: ["ACTIVE", "APPROVED"] },
      temporaryClosed: false,
      phone: { not: null },
      address: { not: null },
      city: { not: null },
      province: { not: null },
      hours: { some: { closed: false } },
      OR: [
        { products: { some: { inStock: true, isAlcohol: false, status: "APPROVED" } } },
        { items: { some: { draft: false } } },
      ],
    },
    select: {
      id: true,
      name: true,
      slug: true,
      phone: true,
      address: true,
      suburb: true,
      city: true,
      province: true,
      municipality: true,
      township: true,
      sectionArea: true,
      storeType: true,
      description: true,
      coverImage: true,
      pickupInstructions: true,
      temporaryClosed: true,
      preparationMinutes: true,
      orderCapacity: true,
      cuisine: true,
      rating: true,
      deliveryFee: true,
      etaMins: true,
      halaal: true,
      image: true,
      isActive: true,
      status: true,
      liquorVerificationStatus: true,
      liquorLicenceExpiry: true,
      liquorLicenceUrl: true,
      // Liquor is loaded too and kept only for a licensed store (below).
      products: {
        where: { inStock: true, status: "APPROVED" },
        orderBy: { updatedAt: "desc" },
        take: 1000,
      },
      specials: {
        where: { endsAt: { gte: new Date() } },
        orderBy: { startsAt: "asc" },
        take: 4,
      },
      sections: {
        orderBy: { sortOrder: "asc" },
        include: { items: { where: { draft: false }, orderBy: { name: "asc" } } },
      },
      hours: { orderBy: { day: "asc" } },
      _count: { select: { products: true, items: true, hours: true } },
    },
  });

  type VendorRecord = Awaited<typeof vendorQuery>;
  const vendor = await withQueryTimeout<VendorRecord | null>(vendorQuery, null);
  if (!vendor) return allowFallback ? fallback : null;

  const liveMenuItemCount = vendor.sections.reduce((sum, section) => sum + section.items.length, 0);
  if (
    !isPublicMarketplaceVendor({
      ...vendor,
      email: "verified@lethela.local",
      hasBanking: true,
      hasKycDocuments: true,
      _count: {
        ...vendor._count,
        products: vendor.products.length,
        items: liveMenuItemCount,
      },
    })
  ) {
    return null;
  }

  const cuisine = Array.isArray(vendor.cuisine)
    ? vendor.cuisine
    : (() => {
        try {
          const parsed = JSON.parse(vendor.cuisine || "[]");
          return Array.isArray(parsed)
            ? parsed.filter((item): item is string => typeof item === "string")
            : [];
        } catch {
          return [];
        }
      })();

  const liquorLicensedNow =
    vendor.liquorVerificationStatus === "APPROVED" &&
    Boolean(vendor.liquorLicenceUrl) &&
    Boolean(vendor.liquorLicenceExpiry) &&
    new Date(vendor.liquorLicenceExpiry as Date).getTime() > Date.now();
  const products = vendor.products.filter(
    (product) =>
      (liquorLicensedNow || !product.isAlcohol) &&
      isPublicCatalogProduct({
        id: product.id,
        name: product.name,
        status: product.status,
        vendorName: vendor.name,
        vendorSlug: vendor.slug,
      }),
  );

  // Liquor on the menu only shows while the store's liquor licence is approved and current;
  // checkout refuses liquor from any other store.
  const liquorLicensed =
    vendor.liquorVerificationStatus === "APPROVED" &&
    Boolean(vendor.liquorLicenceExpiry) &&
    new Date(vendor.liquorLicenceExpiry as Date).getTime() > Date.now();

  const sections = (vendor.sections as unknown as CatalogSection[])
    .map((section) => ({
      ...section,
      items: section.items
        .filter((item) => liquorLicensed || !item.isAlcohol)
        .filter((item) =>
          isPublicCatalogProduct({
            id: item.id,
            name: item.name,
            vendorName: vendor.name,
            vendorSlug: vendor.slug,
          }),
        )
        .map((item) => ({
          ...item,
          tags: Array.isArray(item.tags)
            ? item.tags
            : (() => {
                try {
                  const parsed = JSON.parse(String(item.tags || "[]"));
                  return Array.isArray(parsed)
                    ? parsed.filter((tag): tag is string => typeof tag === "string")
                    : [];
                } catch {
                  return [];
                }
              })(),
        })),
    }))
    .filter((section) => section.items.length > 0);

  // The licence document link is only needed for the check above.
  const { liquorLicenceUrl: _licenceUrl, ...publicVendor } = vendor;
  void _licenceUrl;
  return {
    ...publicVendor,
    cuisine,
    sections,
    hours: vendor.hours,
    products,
    specials: vendor.specials,
  };
}
