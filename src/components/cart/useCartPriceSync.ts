"use client";

import { useEffect, useMemo } from "react";
import { useCart } from "@/store/cart";

type QuotedPrice = { itemId: string; priceCents: number; wasPriceCents?: number | null };

/** Keeps cart prices equal to what payment charges today (markup and running specials). */
export function useCartPriceSync(enabled = true) {
  const items = useCart((state) => state.items);
  const setPrices = useCart((state) => state.setPrices);
  const vendorId = items[0]?.vendorId ?? null;
  const key = useMemo(
    () =>
      items
        .map((item) => item.itemId)
        .sort()
        .join(","),
    [items],
  );

  useEffect(() => {
    if (!enabled || !vendorId || !key) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/cart/quote", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ vendorId, itemIds: key.split(",") }),
          signal: controller.signal,
        });
        const json = await response.json().catch(() => null);
        if (!response.ok || !json?.ok || !Array.isArray(json.items)) return;
        setPrices(
          (json.items as Array<QuotedPrice & { available?: boolean }>).filter(
            (item) => item.available,
          ),
        );
      } catch {
        // Payment checks prices again, so a failed refresh only delays the update.
      }
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [enabled, key, setPrices, vendorId]);
}
