"use client";

import { Search } from "lucide-react";
import { useDeferredValue, useMemo, useState } from "react";
import ProductCard, { type ProductLite } from "@/components/ProductCard";
import { filterStoreItems } from "@/lib/store-search";

type StoreProduct = Omit<ProductLite, "vendor">;
type StoreAisle = { id: string; title: string; items: StoreProduct[] };

// A short menu is quicker to scan than to search.
const SEARCH_FROM = 12;

/** A store's products in aisles, with a search box for bigger ranges. */
export default function StoreProducts({
  aisles,
  vendor,
}: {
  aisles: StoreAisle[];
  vendor: ProductLite["vendor"];
}) {
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const total = aisles.reduce((sum, aisle) => sum + aisle.items.length, 0);
  const searching = deferredQuery.trim().length >= 2;
  const shown = useMemo(
    () =>
      searching
        ? aisles
            .map((aisle) => ({ ...aisle, items: filterStoreItems(aisle.items, deferredQuery) }))
            .filter((aisle) => aisle.items.length > 0)
        : aisles,
    [aisles, deferredQuery, searching],
  );
  const found = shown.reduce((sum, aisle) => sum + aisle.items.length, 0);

  if (total === 0) return null;

  return (
    <>
      {total >= SEARCH_FROM ? (
        <div className="mb-4 max-w-xl">
          <label className="relative block">
            <span className="sr-only">Search this store</span>
            <Search
              aria-hidden
              className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
            />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              maxLength={80}
              placeholder="Search this store"
              className="min-h-12 w-full rounded-full border border-slate-300 bg-white pl-11 pr-4 text-base text-black outline-none ring-lethela-primary/40 transition focus:ring-4"
            />
          </label>
          <p aria-live="polite" className={searching ? "mt-2 text-sm text-slate-600" : "sr-only"}>
            {searching
              ? found === 0
                ? `Nothing in this store matches "${deferredQuery.trim()}". Try a shorter word.`
                : `${found} ${found === 1 ? "item" : "items"} found`
              : ""}
          </p>
        </div>
      ) : null}

      {shown.length > 1 ? (
        <nav
          aria-label="Aisles"
          className="sticky top-16 z-20 -mx-4 mb-6 flex gap-2 overflow-x-auto border-b border-slate-200 bg-white/95 px-4 py-3 sm:top-20"
        >
          {shown.map((aisle) => (
            <a
              key={aisle.id}
              href={`#aisle-${aisle.id}`}
              className="shrink-0 rounded-full border border-slate-200 px-3 py-1.5 text-sm text-slate-700 transition-colors hover:border-lethela-primary hover:text-slate-900"
            >
              {aisle.title} <span className="text-slate-500">{aisle.items.length}</span>
            </a>
          ))}
        </nav>
      ) : null}

      {shown.map((aisle) => (
        <div
          key={aisle.id}
          id={`aisle-${aisle.id}`}
          className="scroll-mt-36 [&:not(:first-of-type)]:mt-10"
        >
          {aisle.title ? (
            <h3 className="mb-4 text-xl font-bold tracking-tight">
              {aisle.title}{" "}
              <span className="text-sm font-normal text-slate-500">{aisle.items.length}</span>
            </h3>
          ) : null}
          <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
            {aisle.items.map((product) => (
              <ProductCard key={product.id} variant="store" p={{ ...product, vendor }} />
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
