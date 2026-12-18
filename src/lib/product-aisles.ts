import { productFacts } from "@/lib/product-facts";

// Store page aisles, in the order a shopper scans a drinks store. Each product goes into one
// aisle by the type read from its name; anything unrecognised lands in "More".
const AISLES: Array<{ id: string; title: string; kinds: string[] }> = [
  { id: "beer", title: "Beer", kinds: ["Beer"] },
  { id: "cider", title: "Cider", kinds: ["Cider"] },
  { id: "coolers", title: "Spirit coolers", kinds: ["Spirit cooler"] },
  { id: "wine", title: "Wine", kinds: ["Wine"] },
  {
    id: "spirits",
    title: "Spirits",
    kinds: ["Whisky", "Vodka", "Gin", "Rum", "Brandy", "Cognac", "Liqueur", "Shooter"],
  },
  {
    id: "soft-drinks",
    title: "Soft drinks",
    kinds: ["Soft drink", "Juice", "Water", "Sports drink", "Milk"],
  },
  { id: "energy", title: "Energy drinks", kinds: ["Energy drink"] },
  { id: "snacks", title: "Snacks", kinds: ["Snack"] },
  { id: "ice", title: "Ice & extras", kinds: ["Ice", "Accessory"] },
];

export type Aisle<T> = { id: string; title: string; items: T[] };

export function groupIntoAisles<
  T extends { name: string; priceCents: number; isAlcohol?: boolean | null; image?: string | null },
>(products: T[]): Array<Aisle<T>> {
  const byAisle = new Map<string, T[]>();
  for (const product of products) {
    const kind = productFacts(product).kind;
    const aisle = AISLES.find((entry) => kind && entry.kinds.includes(kind))?.id ?? "more";
    byAisle.set(aisle, [...(byAisle.get(aisle) ?? []), product]);
  }
  // Within an aisle, products with a photo come first, then by name.
  const ordered = (items: T[]) =>
    [...items].sort(
      (left, right) =>
        Number(Boolean(right.image)) - Number(Boolean(left.image)) ||
        left.name.localeCompare(right.name),
    );
  return [...AISLES, { id: "more", title: "More", kinds: [] }]
    .filter((aisle) => byAisle.has(aisle.id))
    .map((aisle) => ({ id: aisle.id, title: aisle.title, items: ordered(byAisle.get(aisle.id)!) }));
}
