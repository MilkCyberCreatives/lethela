// /src/store/cart.ts
import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";

export type CartItem = {
  itemId: string;
  vendorId: string;
  vendorSlug: string;
  deliveryFeeCents?: number | null;
  name: string;
  priceCents: number;
  qty: number;
  image?: string | null;
  isAlcohol?: boolean;
  /** The usual price when a special is running, shown crossed out. */
  wasPriceCents?: number | null;
};

type CartState = {
  items: CartItem[];
  vendorLockedTo?: string | null; // only one vendor at a time (MVP)
  add: (item: Omit<CartItem, "qty">, qty?: number) => void;
  inc: (itemId: string) => void;
  dec: (itemId: string) => void;
  remove: (itemId: string) => void;
  clear: () => void;
  /** Applies today's prices from the server (markup and specials) to items in the cart. */
  setPrices: (
    prices: Array<{ itemId: string; priceCents: number; wasPriceCents?: number | null }>,
  ) => void;
  subtotal: () => number;
  count: () => number;
  deliveryTotal: () => number;
};

export const DELIVERY_FEE_PER_ITEM_CENTS = 1000;

function isLegacyDemoCartItem(item: Partial<CartItem>) {
  return (
    String(item.vendorSlug || "").startsWith("demo-") ||
    String(item.vendorId || "").startsWith("vendor-demo")
  );
}

export function sanitizePersistedCartState(input: unknown) {
  if (!input || typeof input !== "object") return { items: [], vendorLockedTo: null };

  const candidate = input as Partial<CartState>;
  const items = Array.isArray(candidate.items)
    ? candidate.items.filter(
        (item) =>
          item &&
          !isLegacyDemoCartItem(item) &&
          typeof item.itemId === "string" &&
          typeof item.vendorId === "string" &&
          Number.isInteger(item.qty) &&
          Number(item.qty) > 0 &&
          Number(item.qty) <= 99 &&
          Number.isInteger(item.priceCents) &&
          Number(item.priceCents) >= 0,
      )
    : [];

  return {
    ...candidate,
    items,
    vendorLockedTo: items[0]?.vendorId ?? null,
  };
}

export const useCart = create<CartState>()(
  persist(
    (set, get) => ({
      items: [],
      vendorLockedTo: null,
      add: (item, qty = 1) => {
        const st = get();
        if (st.vendorLockedTo && st.vendorLockedTo !== item.vendorId) {
          if (typeof window !== "undefined") {
            window.dispatchEvent(new CustomEvent("lethela:cart-vendor-conflict"));
          }
          return;
        }
        const safeQty = Math.min(99, Math.max(1, Math.round(qty)));
        const nextItemsBase = st.items;
        const existing = nextItemsBase.find((i) => i.itemId === item.itemId);
        if (existing) {
          set({
            items: nextItemsBase.map((cartItem) =>
              cartItem.itemId === item.itemId
                ? { ...cartItem, ...item, qty: Math.min(99, cartItem.qty + safeQty) }
                : cartItem,
            ),
            vendorLockedTo: item.vendorId,
          });
        } else {
          set({
            items: [...nextItemsBase, { ...item, qty: safeQty }],
            vendorLockedTo: item.vendorId,
          });
        }
      },
      inc: (itemId) => {
        const st = get();
        const it = st.items.find((i) => i.itemId === itemId);
        if (it) {
          it.qty = Math.min(99, it.qty + 1);
          set({ items: [...st.items] });
        }
      },
      dec: (itemId) => {
        const st = get();
        const it = st.items.find((i) => i.itemId === itemId);
        if (it) {
          it.qty -= 1;
          if (it.qty <= 0) {
            set({ items: st.items.filter((i) => i.itemId !== itemId) });
          } else {
            set({ items: [...st.items] });
          }
          if (get().items.length === 0) set({ vendorLockedTo: null });
        }
      },
      remove: (itemId) => {
        const st = get();
        const next = st.items.filter((i) => i.itemId !== itemId);
        set({ items: next });
        if (next.length === 0) set({ vendorLockedTo: null });
      },
      clear: () => set({ items: [], vendorLockedTo: null }),
      setPrices: (prices) => {
        const byId = new Map(prices.map((price) => [price.itemId, price]));
        let changed = false;
        const next = get().items.map((item) => {
          const price = byId.get(item.itemId);
          if (!price || !Number.isInteger(price.priceCents) || price.priceCents < 0) return item;
          const wasPriceCents = price.wasPriceCents ?? null;
          if (
            item.priceCents === price.priceCents &&
            (item.wasPriceCents ?? null) === wasPriceCents
          )
            return item;
          changed = true;
          return { ...item, priceCents: price.priceCents, wasPriceCents };
        });
        if (changed) set({ items: next });
      },
      subtotal: () => get().items.reduce((sum, i) => sum + i.priceCents * i.qty, 0),
      count: () => get().items.reduce((sum, i) => sum + i.qty, 0),
      deliveryTotal: () =>
        get().items.reduce((sum, i) => sum + i.qty * DELIVERY_FEE_PER_ITEM_CENTS, 0),
    }),
    {
      name: "lethela_cart",
      // Version 3: item prices now include Lethela's markup, so carts saved with the
      // older store prices start empty instead of showing a price that changes at checkout.
      version: 3,
      storage: createJSONStorage(() => localStorage),
      partialize: (st) => ({ items: st.items, vendorLockedTo: st.vendorLockedTo }),
      migrate: (persistedState, version) =>
        version < 3 ? sanitizePersistedCartState({}) : sanitizePersistedCartState(persistedState),
      merge: (persistedState, currentState) => ({
        ...currentState,
        ...sanitizePersistedCartState(persistedState),
      }),
    },
  ),
);
