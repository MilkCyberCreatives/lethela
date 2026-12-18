import { prisma } from "@/lib/db";
import { withQueryTimeout } from "@/lib/query-timeout";
import { bestSpecialFor, priceWithSpecial } from "@/lib/special-pricing";
import { getActiveSpecials } from "@/lib/specials";
import type { ProductLite } from "@/components/ProductCard";

/**
 * Full product cards for search results, in the order search ranked them, priced as the
 * customer pays (markup and any running special). Products no longer for sale are dropped.
 */
export async function loadSearchProducts(ids: string[]): Promise<ProductLite[]> {
  if (!ids.length) return [];
  const rows = await withQueryTimeout(
    prisma.product.findMany({
      where: { id: { in: ids.slice(0, 60) }, status: "APPROVED", inStock: true },
      select: {
        id: true,
        name: true,
        description: true,
        image: true,
        priceCents: true,
        isAlcohol: true,
        vendor: { select: { id: true, name: true, slug: true, deliveryFee: true } },
      },
    }),
    [],
  );
  if (!rows.length) return [];
  const specials = await getActiveSpecials(Array.from(new Set(rows.map((row) => row.vendor.id))));
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.flatMap((id) => {
    const row = byId.get(id);
    if (!row) return [];
    const price = priceWithSpecial(row.priceCents, bestSpecialFor(specials, row.vendor.id, row.id));
    return [
      {
        id: row.id,
        name: row.name,
        description: row.description,
        image: row.image,
        isAlcohol: row.isAlcohol,
        vendor: row.vendor,
        priceCents: price.priceCents,
        wasPriceCents: price.wasPriceCents,
        discountPct: price.discountPct,
      },
    ];
  });
}
