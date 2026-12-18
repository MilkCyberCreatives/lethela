import { customerPriceCents } from "@/lib/pricing";

// A store's special (Special in the database). A special with no productId is store-wide.
export type ActiveSpecial = {
  id: string;
  vendorId: string;
  productId: string | null;
  title: string;
  discountPct: number;
  endsAt: Date | string;
};

export const MAX_SPECIAL_DISCOUNT_PCT = 90;

/** The store's price after its own special discount. The store receives this amount. */
export function specialStorePriceCents(storePriceCents: number, discountPct: number) {
  const store = Math.max(0, Math.round(Number(storePriceCents) || 0));
  const pct = Math.min(MAX_SPECIAL_DISCOUNT_PCT, Math.max(0, Math.round(Number(discountPct) || 0)));
  return Math.round((store * (100 - pct)) / 100);
}

/** The best special for one item: its own special or a store-wide one, whichever saves more. */
export function bestSpecialFor(
  specials: ActiveSpecial[],
  vendorId: string,
  productId: string | null,
): ActiveSpecial | null {
  let best: ActiveSpecial | null = null;
  for (const special of specials) {
    if (special.vendorId !== vendorId) continue;
    if (special.productId && special.productId !== productId) continue;
    if (!best || special.discountPct > best.discountPct) best = special;
  }
  return best;
}

export type SpecialPrice = {
  /** What the customer pays: the special store price plus Lethela's markup. */
  priceCents: number;
  /** The customer price without the special, shown crossed out. Null when there is no special. */
  wasPriceCents: number | null;
  /** What the store receives. */
  storePriceCents: number;
  specialTitle: string | null;
  discountPct: number | null;
};

export function priceWithSpecial(
  storePriceCents: number,
  special: ActiveSpecial | null,
): SpecialPrice {
  const regular = customerPriceCents(storePriceCents);
  if (!special || special.discountPct <= 0) {
    return {
      priceCents: regular,
      wasPriceCents: null,
      storePriceCents: Math.max(0, Math.round(storePriceCents)),
      specialTitle: null,
      discountPct: null,
    };
  }
  const store = specialStorePriceCents(storePriceCents, special.discountPct);
  const price = customerPriceCents(store);
  return {
    priceCents: price,
    wasPriceCents: price < regular ? regular : null,
    storePriceCents: store,
    specialTitle: special.title,
    discountPct: Math.min(MAX_SPECIAL_DISCOUNT_PCT, special.discountPct),
  };
}
