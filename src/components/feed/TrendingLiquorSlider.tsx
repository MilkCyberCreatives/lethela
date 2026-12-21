"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Flame } from "lucide-react";
import FeedProductTile from "@/components/feed/FeedProductTile";
import type { TrendingDrink } from "@/lib/trending-liquor";

const AGE_COOKIE = "age_verified=1";

function hasConfirmedAge() {
  return document.cookie.split("; ").some((cookie) => cookie === AGE_COOKIE);
}

/**
 * A swipeable row of the drinks people are buying most, behind a one-tap 18+ confirmation.
 * Drinks are fetched only after that confirmation, so no liquor is in the page before it.
 */
export default function TrendingLiquorSlider() {
  const [state, setState] = useState<"checking" | "ask" | "loading" | "ready" | "empty">(
    "checking",
  );
  const [drinks, setDrinks] = useState<TrendingDrink[]>([]);
  const rail = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setState("loading");
    try {
      const response = await fetch("/api/liquor/trending", { cache: "no-store" });
      const json = (await response.json()) as { ok?: boolean; items?: TrendingDrink[] };
      const items = json.ok && Array.isArray(json.items) ? json.items : [];
      setDrinks(items);
      setState(items.length > 0 ? "ready" : "empty");
    } catch {
      setState("empty");
    }
  }, []);

  useEffect(() => {
    if (hasConfirmedAge()) void load();
    else setState("ask");
  }, [load]);

  function confirmAge() {
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${AGE_COOKIE}; path=/; max-age=2592000; SameSite=Lax${secure}`;
    void load();
  }

  function scrollBy(direction: 1 | -1) {
    const node = rail.current;
    if (!node) return;
    node.scrollBy({ left: direction * node.clientWidth * 0.85, behavior: "smooth" });
  }

  if (state === "ask") {
    return (
      <div className="flex flex-col items-start gap-3 rounded-2xl border border-white/10 bg-white/[0.06] p-5 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-white/80">
          See the drinks your neighbours are ordering most this month.
        </p>
        <button
          type="button"
          onClick={confirmAge}
          className="press inline-flex min-h-11 shrink-0 items-center rounded-lg bg-white px-5 text-sm font-bold text-slate-900 hover:bg-slate-100"
        >
          I&apos;m 18 or older, show drinks
        </button>
      </div>
    );
  }

  if (state === "checking" || state === "loading") {
    return (
      <div className="flex gap-3 overflow-hidden" aria-busy="true" aria-label="Loading drinks">
        {Array.from({ length: 6 }, (_, index) => (
          <div
            key={index}
            className="h-56 w-[44%] shrink-0 animate-pulse rounded-2xl bg-white/10 sm:w-[28%] lg:w-[calc((100%-3.75rem)/6)]"
          />
        ))}
      </div>
    );
  }

  if (state === "empty") return null;

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-sm font-semibold text-white">
          <Flame className="h-4 w-4 text-lethela-primary-bright" aria-hidden="true" />
          Trending this month
        </p>
        <div className="hidden gap-2 sm:flex">
          <button
            type="button"
            aria-label="Previous drinks"
            onClick={() => scrollBy(-1)}
            className="grid h-10 w-10 place-items-center rounded-full border border-white/20 text-white hover:bg-white/10"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="More drinks"
            onClick={() => scrollBy(1)}
            className="grid h-10 w-10 place-items-center rounded-full border border-white/20 text-white hover:bg-white/10"
          >
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>
      <div
        ref={rail}
        className="no-scrollbar -mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-1"
      >
        {drinks.map((drink) => (
          <div
            key={drink.id}
            className="relative w-[44%] shrink-0 snap-start rounded-2xl bg-white p-2.5 sm:w-[28%] lg:w-[calc((100%-3.75rem)/6)]"
          >
            {drink.unitsSold > 0 ? (
              <span className="absolute left-4 top-4 z-10 rounded-full bg-lethela-primary px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                Trending
              </span>
            ) : null}
            <FeedProductTile product={drink} />
          </div>
        ))}
      </div>
    </div>
  );
}
