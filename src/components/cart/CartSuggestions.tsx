"use client";

import Image from "next/image";
import { Plus } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { formatZAR } from "@/lib/format";
import { pushEcommerceEvent } from "@/lib/visitor";
import { useCart } from "@/store/cart";

type Suggestion = {
  id: string;
  name: string;
  image: string | null;
  priceCents: number;
  wasPriceCents: number | null;
};

/**
 * "Add a cold drink or a snack": quick adds from the same store, shown in the cart and at
 * checkout. With liquor in the cart it leads with mixers and ice. Below the minimum order it
 * says how much more is needed.
 */
export default function CartSuggestions({
  shortfallCents = 0,
  tone = "dark",
}: {
  shortfallCents?: number;
  tone?: "dark" | "light";
}) {
  const items = useCart((state) => state.items);
  const add = useCart((state) => state.add);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const vendorId = items[0]?.vendorId ?? null;
  const vendorSlug = items[0]?.vendorSlug ?? "";
  const hasAlcohol = items.some((item) => item.isAlcohol);
  const inCart = useMemo(() => new Set(items.map((item) => item.itemId)), [items]);
  const exclude = useMemo(() => [...inCart].sort().join(","), [inCart]);

  useEffect(() => {
    if (!vendorId) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ vendorId, exclude, liquor: hasAlcohol ? "1" : "0" });
    fetch(`/api/cart/suggestions?${params}`, { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((json) => {
        if (json?.ok && Array.isArray(json.items)) setSuggestions(json.items);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [exclude, hasAlcohol, vendorId]);

  const visible = vendorId ? suggestions.filter((item) => !inCart.has(item.id)).slice(0, 6) : [];
  if (!vendorId || visible.length === 0) return null;

  const light = tone === "light";
  const heading =
    shortfallCents > 0
      ? `Add ${formatZAR(shortfallCents)} more to check out`
      : hasAlcohol
        ? "Add mixers, ice or a snack"
        : "Add a cold drink or a snack";

  return (
    <section aria-label="Suggested add-ons" className="mt-3">
      <h3 className={`text-sm font-semibold ${light ? "text-slate-900" : "text-slate-900"}`}>
        {heading}
      </h3>
      <ul className="-mx-1 mt-2 flex snap-x gap-2 overflow-x-auto px-1 pb-1">
        {visible.map((item) => (
          <li
            key={item.id}
            className={`flex w-[8.5rem] shrink-0 snap-start flex-col rounded-xl border p-2 ${
              light ? "border-slate-200 bg-white" : "border-slate-200 bg-slate-50"
            }`}
          >
            <div className="relative h-16 w-full overflow-hidden rounded-lg bg-white">
              {item.image ? (
                <Image src={item.image} alt="" fill sizes="136px" className="object-contain p-1" />
              ) : (
                <span className="grid h-full place-items-center text-lg font-bold text-slate-400">
                  {item.name.trim().charAt(0).toUpperCase()}
                </span>
              )}
            </div>
            <p
              className={`mt-1.5 line-clamp-2 min-h-[2rem] text-xs leading-4 ${
                light ? "text-slate-700" : "text-slate-700"
              }`}
            >
              {item.name}
            </p>
            <div className="mt-1.5 flex items-center justify-between gap-1">
              <span className="text-xs font-bold tabular-nums">
                {formatZAR(item.priceCents)}
                {item.wasPriceCents ? (
                  <s className="ml-1 font-normal opacity-60">{formatZAR(item.wasPriceCents)}</s>
                ) : null}
              </span>
              <button
                type="button"
                aria-label={`Add to cart: ${item.name}`}
                className="press -m-2 grid h-11 w-11 shrink-0 place-items-center rounded-full"
                onClick={() => {
                  add(
                    {
                      itemId: item.id,
                      vendorId,
                      vendorSlug,
                      name: item.name,
                      priceCents: item.priceCents,
                      wasPriceCents: item.wasPriceCents,
                      image: item.image || undefined,
                      isAlcohol: false,
                    },
                    1,
                  );
                  pushEcommerceEvent("add_to_cart", {
                    currency: "ZAR",
                    value: item.priceCents / 100,
                    items: [
                      {
                        item_id: item.id,
                        item_name: item.name,
                        item_list_name: "Cart suggestions",
                        price: item.priceCents / 100,
                        quantity: 1,
                      },
                    ],
                  });
                }}
              >
                <span className="grid h-7 w-7 place-items-center rounded-full bg-lethela-primary text-white">
                  <Plus aria-hidden className="h-4 w-4" />
                </span>
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
