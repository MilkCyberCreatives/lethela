import { restrictedGoods } from "@/lib/errands";

// Lethela's own shop (owner decision, 30 Dec 2026). It sells on the platform like any other store
// and offers "Buy for me" inside it. It is a new shop: nothing from Klipfontein Tavern, which left
// Lethela, is reused. To rename the shop before it is set up, change it here. Once it exists, also
// change the name on its store profile; keep the slug, because links and search results use it.
export const OWN_SHOP = { slug: "lethela-corner", name: "Lethela Corner" } as const;

export function isOwnShop(slug: string | null | undefined) {
  return slug === OWN_SHOP.slug;
}

/** Lethela has no licence for these, so its own shop may not list them. */
export function ownShopItemProblem(name: string) {
  const label = restrictedGoods(name);
  return label === "alcohol" || label === "tobacco and vapes"
    ? `“${name}” can't be sold here: ${OWN_SHOP.name} has no licence for ${label}.`
    : null;
}
