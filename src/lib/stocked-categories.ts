import type { Prisma } from "@prisma/client";
import { cache } from "react";
import { shouldFallbackWhenCatalogEmpty, shouldPreferCatalogFallback } from "@/lib/catalog-runtime";
import { inferProductCategory, type TownshipCategory } from "@/lib/categories";
import { isPublicCatalogProduct } from "@/lib/public-catalog";
import { runBoundedDbQuery } from "@/lib/query-timeout";

/** Approved, in-stock products from stores customers can order from. */
export function liveCategoryProductWhere(isAlcohol: boolean): Prisma.ProductWhereInput {
  return {
    inStock: true,
    status: "APPROVED",
    isAlcohol,
    vendor: {
      isActive: true,
      status: { in: ["ACTIVE", "APPROVED"] },
      temporaryClosed: false,
      email: { not: null },
      phone: { not: null },
      address: { not: null },
      city: { not: null },
      province: { not: null },
      hours: { some: { closed: false } },
      ...(isAlcohol
        ? {
            liquorVerificationStatus: "APPROVED",
            liquorLicenceUrl: { not: null },
            liquorLicenceExpiry: { gt: new Date() },
          }
        : {}),
    },
  };
}

/**
 * The categories that have something to buy right now, so pages can lead with them. Null means
 * "not known" (demo catalogue, or the database did not answer): treat every category as stocked.
 */
export const getStockedCategories = cache(async (): Promise<Set<TownshipCategory> | null> => {
  if (shouldPreferCatalogFallback() || shouldFallbackWhenCatalogEmpty()) return null;
  const select = {
    id: true,
    name: true,
    description: true,
    isAlcohol: true,
    vendor: { select: { name: true, slug: true } },
  } as const;
  try {
    const [products, liquor] = await Promise.all([
      runBoundedDbQuery((db) =>
        db.product.findMany({ where: liveCategoryProductWhere(false), select, take: 3000 }),
      ),
      runBoundedDbQuery((db) =>
        db.product.findMany({ where: liveCategoryProductWhere(true), select, take: 5 }),
      ),
    ]);
    return new Set(
      [...products, ...liquor]
        .filter((product) => isPublicCatalogProduct(product))
        .map((product) => inferProductCategory(product)),
    );
  } catch {
    return null;
  }
});

/** Keeps the given order, with stocked categories in front. */
export function stockedFirst<T>(
  items: readonly T[],
  categoryOf: (item: T) => string,
  stocked: ReadonlySet<string> | null,
): T[] {
  if (!stocked) return [...items];
  return [
    ...items.filter((item) => stocked.has(categoryOf(item))),
    ...items.filter((item) => !stocked.has(categoryOf(item))),
  ];
}
