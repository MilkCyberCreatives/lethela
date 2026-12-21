import type { ProductLite } from "@/components/ProductCard";
import { inferProductCategory } from "@/lib/categories";
import { prisma } from "@/lib/db";
import { CONFIRMED_PAYMENT_STATUSES } from "@/lib/payment-status";
import { isPublicCatalogProduct } from "@/lib/public-catalog";
import { bestSpecialFor, priceWithSpecial } from "@/lib/special-pricing";
import { getActiveSpecials } from "@/lib/specials";
import { rankByTrend } from "@/lib/trend-rank";

const TREND_WINDOW_DAYS = 30;
const QUERY_TIMEOUT_MS = 2500;

async function bounded<T>(work: () => Promise<T>, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(work()).catch(() => fallback),
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), QUERY_TIMEOUT_MS);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Licensed, in-stock drinks from open liquor stores, ranked by trend, for adults only. */
export type TrendingDrink = ProductLite & { unitsSold: number };

export async function getTrendingLiquorProducts(take = 16): Promise<TrendingDrink[]> {
  const since = new Date(Date.now() - TREND_WINDOW_DAYS * 86_400_000);

  const [rows, sales] = await Promise.all([
    bounded(
      () =>
        prisma.product.findMany({
          where: {
            isAlcohol: true,
            inStock: true,
            status: "APPROVED",
            image: { not: null },
            vendor: {
              isActive: true,
              status: { in: ["ACTIVE", "APPROVED"] },
              temporaryClosed: false,
              liquorVerificationStatus: "APPROVED",
              liquorLicenceUrl: { not: null },
              liquorLicenceExpiry: { gt: new Date() },
              hours: { some: { closed: false } },
            },
          },
          select: {
            id: true,
            name: true,
            description: true,
            priceCents: true,
            image: true,
            isAlcohol: true,
            status: true,
            vendor: { select: { id: true, name: true, slug: true, deliveryFee: true } },
          },
          orderBy: { updatedAt: "desc" },
          take: 400,
        }),
      [],
    ),
    bounded(
      () =>
        prisma.orderItem.groupBy({
          by: ["productId"],
          where: {
            productId: { not: null },
            product: { isAlcohol: true },
            order: {
              createdAt: { gte: since },
              paymentStatus: { in: CONFIRMED_PAYMENT_STATUSES },
            },
          },
          _sum: { qty: true },
        }),
      [],
    ),
  ]);

  const unitsSold = new Map<string, number>();
  for (const row of sales) {
    if (row.productId) unitsSold.set(row.productId, row._sum.qty ?? 0);
  }

  // Many listings share one photo; show each photo once so the row does not repeat itself.
  const seenPhotos = new Set<string>();
  const ranked = rankByTrend(
    rows.filter((row) => isPublicCatalogProduct(row)),
    unitsSold,
  ).filter((row) => {
    const photo = row.image ?? "";
    if (seenPhotos.has(photo)) return false;
    seenPhotos.add(photo);
    return true;
  });

  const specials = await getActiveSpecials(null);
  return ranked.slice(0, take).map((item) => {
    const price = priceWithSpecial(
      item.priceCents,
      bestSpecialFor(specials, item.vendor.id, item.id),
    );
    return {
      id: item.id,
      name: item.name,
      description: item.description,
      priceCents: price.priceCents,
      wasPriceCents: price.wasPriceCents,
      discountPct: price.discountPct,
      image: item.image,
      isAlcohol: true,
      vendor: item.vendor,
      category: inferProductCategory({
        name: item.name,
        description: item.description,
        isAlcohol: true,
      }),
      unitsSold: unitsSold.get(item.id) ?? 0,
    };
  });
}
