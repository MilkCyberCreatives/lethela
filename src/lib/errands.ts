import { customerPriceCents, MIN_ORDER_CENTS } from "@/lib/pricing";

// "Buy for me" (owner decision, 26 Dec 2026): a customer lists what they want from any shop
// nearby, pays Lethela online first, and a Lethela rider buys it with that money and delivers it.
// Lethela buys as the customer's agent, so:
// - the customer sets the most that may be spent, and nobody spends more than that;
// - Lethela's fee is shown as its own line, never hidden in the shop's prices;
// - the till slip is kept, and every cent that was not spent goes back to the customer;
// - goods that need a licence to sell or deliver are refused.
// This file has no server imports, so pages can use it too.

/** The internal store every buy-for-me order hangs on. It is never public and never open. */
export const ERRAND_STORE_SLUG = "lethela-buy-for-me";
export const ERRAND_MIN_CENTS = MIN_ORDER_CENTS;
/** Kept low so little money is ever out with one rider. */
export const ERRAND_MAX_CENTS = 60_000;
export const ERRAND_MAX_LINES = 20;

export const ERRAND_SUBSTITUTIONS = {
  CALL: "Call me first",
  SIMILAR: "Buy something similar",
  SKIP: "Leave it out",
} as const;
export type ErrandSubstitution = keyof typeof ERRAND_SUBSTITUTIONS;

/** How the shopping money reached the rider. Riders never use their own money. */
export const ERRAND_MONEY_METHODS = {
  CARD: "Lethela card",
  BANK: "Instant payment to the rider",
  CASH: "Cash or cash voucher",
} as const;
export type ErrandMoneyMethod = keyof typeof ERRAND_MONEY_METHODS;

export type ErrandMoney = {
  riderId: string;
  method: ErrandMoneyMethod;
  reference: string;
  amountCents: number;
  sentAt: string;
  sentBy: string;
  /** Set once the rider has given the unspent money back to Lethela. */
  returnedAt?: string;
};

export type ErrandPurchase = {
  spentCents: number;
  serviceFeeCents: number;
  refundCents: number;
  slipPath: string;
  note: string;
  at: string;
  riderId: string;
};

export type Errand = {
  shopName: string;
  shopArea: string;
  shopLat: number;
  shopLng: number;
  substitution: ErrandSubstitution;
  /** The most the customer lets us spend at the shop. */
  budgetCents: number;
  serviceFeeCents: number;
  /** When the customer agreed that Lethela buys on their behalf. */
  agreedAt: string;
  money?: ErrandMoney;
  /** Money sent and given back in full before anything was bought. */
  earlierMoney?: ErrandMoney[];
  purchase?: ErrandPurchase;
  refundPaidAt?: string;
  refundReference?: string;
};

export type ErrandLine = { name: string; qty: number };

/** Reads the buy-for-me part of a saved order, or null for an ordinary store order. */
export function parseErrand(itemsJson: string | null | undefined): Errand | null {
  try {
    const errand = JSON.parse(itemsJson || "null")?.errand;
    return errand && typeof errand === "object" && typeof errand.shopName === "string"
      ? (errand as Errand)
      : null;
  } catch {
    return null;
  }
}

/** The customer's list as short lines, for example "2 x Bread". */
export function shoppingList(items: unknown): string[] {
  if (!Array.isArray(items)) return [];
  return items.map(
    (item: Partial<ErrandLine>) => `${Number(item?.qty) || 1} x ${String(item?.name || "Item")}`,
  );
}

type ShopFields = {
  name?: string | null;
  address?: string | null;
  suburb?: string | null;
  city?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  phone?: string | null;
};

/**
 * The place a rider collects from. For a buy-for-me order that is the shop the customer named,
 * not the internal store the order hangs on.
 */
export function pickupStore<T extends ShopFields>(
  store: T,
  itemsJson: string | null | undefined,
): T {
  const errand = parseErrand(itemsJson);
  if (!errand) return store;
  const shop: Required<ShopFields> = {
    name: errand.shopName,
    address: errand.shopArea,
    suburb: errand.shopArea,
    city: null,
    latitude: errand.shopLat,
    longitude: errand.shopLng,
    phone: null,
  };
  const overrides = Object.fromEntries(Object.entries(shop).filter(([key]) => key in store));
  return { ...store, ...overrides };
}

/** Lethela's fee, at the same rate as the price markup on store orders. */
export function errandServiceFeeCents(shoppingCents: number) {
  const shopping = Math.max(0, Math.round(Number(shoppingCents) || 0));
  return customerPriceCents(shopping) - shopping;
}

export function errandTotals(input: {
  budgetCents: number;
  deliveryCents: number;
  riderTipCents?: number;
}) {
  const budgetCents = Math.max(0, Math.round(input.budgetCents));
  const deliveryCents = Math.max(0, Math.round(input.deliveryCents));
  const riderTipCents = Math.max(0, Math.round(input.riderTipCents || 0));
  const serviceFeeCents = errandServiceFeeCents(budgetCents);
  return {
    budgetCents,
    serviceFeeCents,
    deliveryCents,
    riderTipCents,
    totalCents: budgetCents + serviceFeeCents + deliveryCents + riderTipCents,
  };
}

/** What goes back to the customer once the slip is in: unspent money and the fee on it. */
export function settleErrand(budgetCents: number, spentCents: number) {
  const spent = Math.min(budgetCents, Math.max(0, Math.round(spentCents)));
  const serviceFeeCents = errandServiceFeeCents(spent);
  return {
    spentCents: spent,
    serviceFeeCents,
    refundCents: budgetCents + errandServiceFeeCents(budgetCents) - spent - serviceFeeCents,
  };
}

/** Lethela's money still with the rider. Unspent money on a Lethela card never left Lethela. */
export function riderHoldsCents(errand: Errand) {
  const money = errand.money;
  if (!money || money.returnedAt || money.method === "CARD") return 0;
  return Math.max(0, money.amountCents - (errand.purchase?.spentCents || 0));
}

/** True while this rider has the money for this shopping trip. */
export function riderHasShoppingMoney(errand: Errand, riderId: string | null | undefined) {
  return Boolean(
    errand.money && !errand.money.returnedAt && riderId && errand.money.riderId === riderId,
  );
}

// ---------------------------------------------------------------- things we do not buy

// Everyday goods whose names contain a word from the list below.
const ALLOWED_PHRASES =
  /\b(?:ginger[\s-]*(?:beer|ale)|root\s*beer|wine\s*gums?|(?:wine|cider|spirit)\s*vinegar|rum\s*(?:and|&|n)\s*raisin|(?:alcohol|sugar)[\s-]*free|non[\s-]*alcoholic|surgical\s*spirits?|brandy\s*(?:snaps?|balls?)|beer\s*(?:batter|battered)|(?:wine|beer|gin|whisky)\s*(?:glass(?:es)?|mugs?)|weed\s*killer|(?:glue|water|toy)\s*guns?)\b/gi;

const RESTRICTED: Array<{ label: string; pattern: RegExp }> = [
  {
    label: "alcohol",
    pattern:
      /\b(?:alcohol(?:ic)?|liquor|booze|beers?|lagers?|ciders?|wines?|champagne|vodka|gin|rum|whisk(?:y|ey)s?|brandy|tequila|cognac|liqueurs?|umqombothi|castle\s*(?:lite|lager)|black\s*label|heineken|hansa|amstel|corona\s*(?:beer|extra)|windhoek|savanna(?:\s*dry)?|hunters?\s*(?:dry|gold)|flying\s*fish|brutal\s*fruit|smirnoff|jagermeister|amarula|klipdrift|hennessy|jameson|johnnie\s*walker|russian\s*bear)\b/i,
  },
  {
    label: "tobacco and vapes",
    pattern:
      /\b(?:cigarettes?|cigars?|tobacco|snuff|vapes?|e-?cig(?:arette)?s?|hubbly|hookah|hooka|nicotine|rizla|entjies?|stuyvesant|marlboro|dunhill|rothmans|pall\s*mall|camel\s*(?:blue|filter)s?)\b/i,
  },
  {
    label: "medicine",
    pattern:
      /\b(?:medicines?|medication|meds|prescriptions?|antibiotics?|pain\s*killers?|panado|disprin|grand-?\s?pa|myprodol|codeine|cough\s*(?:syrup|mixture)|sleeping\s*(?:pills?|tablets?)|viagra)\b/i,
  },
  {
    label: "drugs",
    pattern: /\b(?:dagga|weed|cannabis|cbd|nyaope|cocaine|crystal\s*meth|mandrax)\b/i,
  },
  {
    label: "gas, fuel and fireworks",
    pattern:
      /\b(?:petrol|diesel|paraffin|lpg|gas\s*(?:bottles?|cylinders?|refills?)|cadac\s*refills?|fireworks?|firecrackers?)\b/i,
  },
  {
    label: "airtime, vouchers, money and bets",
    pattern:
      /\b(?:airtime|data\s*bundles?|vouchers?|gift\s*cards?|prepaid\s*(?:electricity|power)|electricity\s*tokens?|cash\s*(?:send|withdrawal|back)|e-?wallet|bitcoin|crypto|lotto|powerball|betting|bets?)\b/i,
  },
  {
    label: "weapons",
    pattern: /\b(?:guns?|firearms?|ammunition|ammo|bullets|pepper\s*spray|tasers?)\b/i,
  },
];

const LIQUOR_SHOP =
  /\b(?:liquors?|bottle\s*stores?|taverns?|shebeens?|tops\s+(?:at|by)\s+spar|tops|wine\s*(?:shop|store|cellar))\b/i;

/** The kind of restricted goods this text asks for, or null when it is fine. */
export function restrictedGoods(text: string): string | null {
  const clean = String(text || "").replace(ALLOWED_PHRASES, " ");
  return RESTRICTED.find((group) => group.pattern.test(clean))?.label ?? null;
}

export function isLiquorShop(shopName: string) {
  return LIQUOR_SHOP.test(String(shopName || ""));
}

export const ERRANDS_CLOSED_MESSAGE =
  "Buy for me is closed right now, so you can't send a request or pay yet.";

export const ERRAND_NOT_ALLOWED =
  "We can't buy alcohol, tobacco or vapes, medicine, gas or fuel, airtime, vouchers, bets or weapons.";

/** A plain sentence saying what is wrong with a request, or null when we can take it. */
export function errandProblem(input: {
  shopName: string;
  lines: ErrandLine[];
  notes?: string;
  budgetCents: number;
}): string | null {
  if (isLiquorShop(input.shopName)) {
    return "We can't shop at liquor stores or taverns. Order drinks from a licensed store on Lethela instead.";
  }
  if (input.lines.length === 0) return "Add at least one thing for us to buy.";
  for (const line of input.lines) {
    const label = restrictedGoods(line.name);
    if (label) return `We can't buy “${line.name}”. This service does not include ${label}.`;
  }
  if (restrictedGoods(input.notes || "")) return ERRAND_NOT_ALLOWED;
  if (input.budgetCents < ERRAND_MIN_CENTS) {
    return `Set at least R${ERRAND_MIN_CENTS / 100} for the shopping.`;
  }
  if (input.budgetCents > ERRAND_MAX_CENTS) {
    return `We can shop for up to R${ERRAND_MAX_CENTS / 100} at a time.`;
  }
  return null;
}

// ---------------------------------------------------------------- hours

const DEFAULT_HOURS = { from: 8, to: 18 };

/** Shopping hours in South African time. BUY_FOR_ME_HOURS, for example "7-20", changes them. */
export function errandHours(setting = process.env.BUY_FOR_ME_HOURS) {
  const match = String(setting || "").match(/^\s*(\d{1,2})\s*-\s*(\d{1,2})\s*$/);
  if (!match) return DEFAULT_HOURS;
  const from = Number(match[1]);
  const to = Number(match[2]);
  return from < to && to <= 24 ? { from, to } : DEFAULT_HOURS;
}

export function errandsOpenAt(now: Date, hours = errandHours()) {
  // South Africa is UTC+2 all year.
  const hour = (now.getUTCHours() + 2) % 24;
  return hour >= hours.from && hour < hours.to;
}

export function errandHoursLabel(hours = errandHours()) {
  const label = (hour: number) => `${String(hour).padStart(2, "0")}:00`;
  return `${label(hours.from)} to ${label(hours.to)}`;
}

// ---------------------------------------------------------------- what the customer sees

type StageText = { label: string; detail: string };

/** Tracking wording for buy-for-me orders, by the stage shown on the tracking page. */
export const ERRAND_STAGES: Record<string, StageText> = {
  PENDING: { label: "Waiting for payment", detail: "We start once your payment is confirmed." },
  ACCEPTED: { label: "Finding a rider", detail: "You have paid. We are asking riders nearby." },
  PREPARING: { label: "Rider is shopping", detail: "Your rider is buying the items on your list." },
  PICKED_UP: { label: "Shopping done", detail: "Your items are bought and the slip is saved." },
  ON_THE_WAY: { label: "On the way", detail: "Your rider is on the way to you now." },
  DELIVERED: { label: "Delivered", detail: "Your shopping has been delivered." },
  CANCELLED: { label: "Cancelled", detail: "This request was cancelled." },
};

/** Maps an order status to the tracking stage that fits a buy-for-me order. */
export function errandTrackingStatus(status: string) {
  if (status === "READY_FOR_PICKUP") return "ACCEPTED";
  if (status === "RIDER_ASSIGNED") return "PREPARING";
  if (["REFUNDED", "FAILED"].includes(status)) return "CANCELLED";
  return status;
}

/** What the customer may see of their own request; rider money and slip paths stay private. */
export function publicErrand(errand: Errand) {
  return {
    shopName: errand.shopName,
    shopArea: errand.shopArea,
    substitution: ERRAND_SUBSTITUTIONS[errand.substitution] ?? "",
    budgetCents: errand.budgetCents,
    serviceFeeCents: errand.purchase?.serviceFeeCents ?? errand.serviceFeeCents,
    spentCents: errand.purchase?.spentCents ?? null,
    refundCents: errand.purchase?.refundCents ?? null,
    refundPaid: Boolean(errand.refundPaidAt),
    hasSlip: Boolean(errand.purchase?.slipPath),
    note: errand.purchase?.note || "",
  };
}
export type PublicErrand = ReturnType<typeof publicErrand>;
