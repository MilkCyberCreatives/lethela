import { prisma } from "@/lib/db";
import { bestSpecialFor, priceWithSpecial } from "@/lib/special-pricing";
import { getActiveSpecials } from "@/lib/specials";

export type QuotedItem = {
  itemId: string;
  name: string;
  priceCents: number;
  wasPriceCents: number | null;
  image: string | null;
  isAlcohol: boolean;
};

/** Today's customer prices for a store's items (markup and running specials included). */
export async function quoteStoreItems(vendorId: string, itemIds: string[]) {
  const ids = [...new Set(itemIds)].slice(0, 80);
  if (ids.length === 0) return new Map<string, QuotedItem>();
  const [products, menuItems, specials] = await Promise.all([
    prisma.product.findMany({
      where: { vendorId, id: { in: ids }, inStock: true, status: "APPROVED" },
      select: { id: true, name: true, priceCents: true, image: true, isAlcohol: true },
    }),
    prisma.item.findMany({
      where: { vendorId, id: { in: ids }, draft: false },
      select: { id: true, name: true, priceCents: true, image: true, isAlcohol: true },
    }),
    getActiveSpecials([vendorId]),
  ]);
  const quoted = new Map<string, QuotedItem>();
  for (const [rows, isProduct] of [
    [products, true],
    [menuItems, false],
  ] as const) {
    for (const row of rows) {
      const price = priceWithSpecial(
        row.priceCents,
        bestSpecialFor(specials, vendorId, isProduct ? row.id : null),
      );
      quoted.set(row.id, {
        itemId: row.id,
        name: row.name,
        priceCents: price.priceCents,
        wasPriceCents: price.wasPriceCents,
        image: row.image ?? null,
        isAlcohol: Boolean(row.isAlcohol),
      });
    }
  }
  return quoted;
}

/** The store's drinks and snacks, priced for customers, for cart suggestions. */
export async function storeAddOnCandidates(vendorId: string) {
  const [products, specials] = await Promise.all([
    prisma.product.findMany({
      where: { vendorId, inStock: true, status: "APPROVED", isAlcohol: false },
      select: { id: true, name: true, priceCents: true, image: true },
      orderBy: { updatedAt: "desc" },
      take: 200,
    }),
    getActiveSpecials([vendorId]),
  ]);
  return products.map((row) => {
    const price = priceWithSpecial(row.priceCents, bestSpecialFor(specials, vendorId, row.id));
    return {
      id: row.id,
      name: row.name,
      image: row.image ?? null,
      priceCents: price.priceCents,
      wasPriceCents: price.wasPriceCents,
    };
  });
}
