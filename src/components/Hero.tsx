"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MapPin, Mic, Navigation, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import HeroShowcase from "@/components/HeroShowcase";
import type { HeroPlacement } from "@/lib/hero-placements";
import { Input } from "@/components/ui/input";
import {
  OUTSIDE_AREA_MESSAGE,
  accuracyNote,
  describeDeviceLocation,
  deviceLocationMessage,
  locateDevice,
} from "@/lib/device-location";
import { formatZAR } from "@/lib/format";
import type { MarketplaceLaunchStatus } from "@/lib/launch-readiness";
import { persistPreferredLocation, readPreferredLocation } from "@/lib/location-preference";
import { pushDataLayerEvent, trackVisitorEvent } from "@/lib/visitor";
import type { Vendor } from "@/types";

const LocationPicker = dynamic(() => import("@/components/LocationPicker"), {
  ssr: false,
  loading: () => (
    <div
      className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-500"
      role="status"
    >
      Loading location search…
    </div>
  ),
});

type Suggestion = {
  id: string;
  kind: "vendor" | "product" | "category";
  title: string;
  image?: string | null;
  slug?: string | null;
  vendorName?: string | null;
  subtitle?: string | null;
  priceCents?: number | null;
  score: number;
  href?: string;
};

/** Where a suggestion opens: a product on its own page, a store on its page. */
function suggestionHref(suggestion: Suggestion) {
  if (suggestion.href) return suggestion.href;
  if (suggestion.kind === "product") return `/products/${suggestion.id}`;
  return suggestion.slug ? `/vendors/${suggestion.slug}` : null;
}

type SpeechRecognitionEventLike = {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
};

type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
};

declare global {
  interface Window {
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    SpeechRecognition?: new () => SpeechRecognitionLike;
  }
}

export type HeroSpotlight = Pick<
  Vendor,
  | "id"
  | "slug"
  | "name"
  | "logo"
  | "storeType"
  | "area"
  | "eta"
  | "hours"
  | "isOpen"
  | "temporaryClosed"
>;

type HeroProps = {
  initialArea?: string | null;
  launchStatus?: MarketplaceLaunchStatus;
  spotlight?: HeroSpotlight | null;
  /** Paid placements showing today (see src/lib/hero-placements.ts). */
  hasLiquor?: boolean;
  placements?: { main: HeroPlacement[]; side: HeroPlacement[] };
};

const fallbackLaunchStatus: MarketplaceLaunchStatus = {
  phase: "PRE_LAUNCH",
  eyebrow: "Now open in Klipfontein View. New stores and riders are joining every day.",
  headline: "Township favourites, delivered fast.",
  description:
    "Order KoTa, chicken and everyday essentials from local stores, delivered by community riders.",
};

export default function Hero({
  initialArea = null,
  launchStatus = fallbackLaunchStatus,
  spotlight = null,
  hasLiquor = false,
  placements = { main: [], side: [] },
}: HeroProps) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);
  const [loading, setLoading] = useState(false);
  const [searchNotice, setSearchNotice] = useState<string | null>(null);
  const [suggests, setSuggests] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const acRef = useRef<HTMLDivElement>(null);
  const blurTimeout = useRef<number | null>(null);
  const suggestionCache = useRef<Map<string, { results: Suggestion[]; hiddenLiquor: number }>>(
    new Map(),
  );
  const [hiddenLiquor, setHiddenLiquor] = useState(0);
  const [listening, setListening] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const [showLocationPicker, setShowLocationPicker] = useState(false);
  const [locationLoading, setLocationLoading] = useState(false);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const [activeArea, setActiveArea] = useState<string | null>(
    () => readPreferredLocation()?.label || initialArea || null,
  );

  useEffect(() => {
    const syncLocation = () => {
      const next = readPreferredLocation()?.label || initialArea || null;
      setActiveArea((current) => (current === next ? current : next));
    };

    syncLocation();
    window.addEventListener("lethela:location-changed", syncLocation);
    window.addEventListener("storage", syncLocation);
    window.addEventListener("focus", syncLocation);
    document.addEventListener("visibilitychange", syncLocation);
    return () => {
      window.removeEventListener("lethela:location-changed", syncLocation);
      window.removeEventListener("storage", syncLocation);
      window.removeEventListener("focus", syncLocation);
      document.removeEventListener("visibilitychange", syncLocation);
    };
  }, [initialArea]);

  const runSearch = async () => {
    const query = q.trim();
    if (query.length < 2) {
      setSearchNotice("Enter at least two letters to search.");
      return;
    }

    setSearchNotice(null);
    setLoading(true);
    try {
      void trackVisitorEvent({
        type: "search",
        path: typeof window !== "undefined" ? window.location.pathname : undefined,
        searchQuery: query,
        preferredArea: activeArea,
      });
      pushDataLayerEvent("search", {
        search_term: query,
        preferred_area: activeArea,
      });
      // The full results page shows stores, items with prices and add-to-cart, and spelling help.
      router.push(`/search?q=${encodeURIComponent(query)}`);
    } catch {
      setLoading(false);
    }
  };

  useEffect(() => {
    setActiveIndex(-1);
  }, [suggests]);

  useEffect(() => {
    const text = q.trim();
    if (text.length < 2) {
      setSuggests([]);
      setHiddenLiquor(0);
      setOpen(false);
      return;
    }

    const cacheKey = text.toLowerCase();
    const cached = suggestionCache.current.get(cacheKey);
    if (cached) {
      setSuggests(cached.results);
      setHiddenLiquor(cached.hiddenLiquor);
      setOpen(cached.results.length > 0 || cached.hiddenLiquor > 0);
      return;
    }

    const controller = new AbortController();
    const timeoutId = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/ai/semantic-search", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ q: text }),
          signal: controller.signal,
        });
        const json = await response.json().catch(() => ({}));
        const results = Array.isArray(json?.results) ? (json.results as Suggestion[]) : [];
        const hidden = Number(json?.hiddenLiquor) || 0;
        suggestionCache.current.set(cacheKey, { results, hiddenLiquor: hidden });
        setSuggests(results);
        setHiddenLiquor(hidden);
        setOpen(results.length > 0 || hidden > 0);
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
        setSuggests([]);
      }
    }, 320);

    return () => {
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [q]);

  useEffect(() => {
    function onDocClick(event: MouseEvent) {
      if (!acRef.current) return;
      if (!acRef.current.contains(event.target as Node)) setOpen(false);
    }

    document.addEventListener("click", onDocClick);
    return () => document.removeEventListener("click", onDocClick);
  }, []);

  useEffect(() => {
    return () => {
      if (blurTimeout.current) window.clearTimeout(blurTimeout.current);
    };
  }, []);

  useEffect(() => {
    const SpeechRecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognitionCtor) {
      setVoiceSupported(false);
      return;
    }

    setVoiceSupported(true);
    const recognition = new SpeechRecognitionCtor();
    recognition.lang = "en-ZA";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      const text = event.results[0]?.[0]?.transcript || "";
      setQ(text);
    };
    recognition.onend = () => setListening(false);
    recRef.current = recognition;
  }, []);

  const startListening = () => {
    if (!recRef.current) {
      setSearchNotice("Voice search is not supported on this browser.");
      return;
    }

    try {
      setSearchNotice(null);
      setListening(true);
      recRef.current.start();
    } catch {
      setListening(false);
    }
  };

  async function handleUseCurrentLocation() {
    setLocationLoading(true);
    setLocationNotice(null);
    try {
      const located = await locateDevice();
      if (!located.ok) {
        setLocationNotice(deviceLocationMessage(located.reason));
        if (located.reason !== "timeout") setShowLocationPicker(true);
        return;
      }

      const area = await describeDeviceLocation(located.point);
      const savedLocation = persistPreferredLocation({
        label: area.label,
        suburb: area.suburb || area.label,
        city: area.city,
        lat: located.point.lat,
        lng: located.point.lng,
        source: "device",
        accuracyMeters: located.accuracyMeters ?? undefined,
      });
      if (!savedLocation) {
        setLocationNotice("We found you but could not save your location. Type your area instead.");
        setShowLocationPicker(true);
        return;
      }

      setActiveArea(savedLocation.label);
      setLocationNotice(
        area.inServiceArea
          ? `Showing stores near ${savedLocation.label}.${accuracyNote(located.accuracyMeters)}`
          : OUTSIDE_AREA_MESSAGE,
      );
      pushDataLayerEvent("use_my_location", {
        preferred_area: savedLocation.label,
        accuracy_meters: located.accuracyMeters,
        in_service_area: area.inServiceArea,
      });
      setShowLocationPicker(false);
      router.refresh();
    } finally {
      setLocationLoading(false);
    }
  }

  // Everything here comes from live data: the open store, its delivery time and the area.
  const area = spotlight?.area || "Klipfontein View";

  return (
    // No `overflow-hidden` here: clipping the section would cut off the search autocomplete.
    <section className="relative bg-white text-slate-900" aria-labelledby="home-hero-title">
      <div className="container w-full pb-2 pt-5 md:pt-8">
        <div className="flex w-full flex-col items-center">
          <h1
            id="home-hero-title"
            className="w-full text-center text-[1.75rem] font-bold leading-tight tracking-[-0.02em] sm:text-[2.25rem]"
          >
            What can we bring you in {area}?
          </h1>
          <p className="sr-only">{launchStatus.description}</p>

          <div
            className="relative z-40 mx-auto mt-4 w-full max-w-3xl rounded-2xl bg-white text-slate-900 shadow-[0_6px_24px_-10px_rgba(15,23,42,0.28)] ring-1 ring-slate-200"
            ref={acRef}
          >
            <form
              className="relative flex h-16 w-full items-center gap-1 rounded-t-2xl p-2 pl-4 focus-within:ring-2 focus-within:ring-inset focus-within:ring-lethela-primary/40"
              onSubmit={(event) => {
                event.preventDefault();
                setOpen(false);
                void runSearch();
              }}
              aria-label="Search shops and items"
            >
              <Search aria-hidden className="pointer-events-none h-5 w-5 shrink-0 text-slate-400" />
              <div className="relative h-full flex-1">
                <Input
                  placeholder="Search kota, groceries, chicken, spaza shops..."
                  value={q}
                  onFocus={() => (suggests.length > 0 || hiddenLiquor > 0) && setOpen(true)}
                  onChange={(event) => setQ(event.target.value)}
                  onBlur={() => {
                    blurTimeout.current = window.setTimeout(() => setOpen(false), 120);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") {
                      setOpen(false);
                      return;
                    }
                    if (!open || suggests.length === 0) return;
                    if (event.key === "ArrowDown") {
                      event.preventDefault();
                      setActiveIndex((index) => (index + 1) % suggests.length);
                    } else if (event.key === "ArrowUp") {
                      event.preventDefault();
                      setActiveIndex((index) => (index <= 0 ? suggests.length - 1 : index - 1));
                    } else if (event.key === "Enter" && activeIndex >= 0) {
                      const href = suggestionHref(suggests[activeIndex]);
                      if (href) {
                        event.preventDefault();
                        setOpen(false);
                        router.push(href);
                      }
                    }
                  }}
                  role="combobox"
                  aria-expanded={open && (suggests.length > 0 || hiddenLiquor > 0)}
                  aria-controls="hero-search-suggestions"
                  aria-autocomplete="list"
                  aria-activedescendant={
                    activeIndex >= 0 ? `hero-suggestion-${activeIndex}` : undefined
                  }
                  className="h-full border-0 bg-transparent px-2 text-base text-slate-900 shadow-none placeholder:text-slate-400 focus-visible:ring-0 focus-visible:ring-offset-0"
                  aria-label="Search Lethela"
                />
                {open && (suggests.length > 0 || hiddenLiquor > 0) ? (
                  <div
                    id="hero-search-suggestions"
                    role="listbox"
                    aria-label="Search suggestions"
                    className="absolute -left-10 right-0 top-full z-40 mt-3 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl sm:-right-40"
                    onMouseDown={(event) => event.preventDefault()}
                  >
                    {suggests.map((suggestion, index) => {
                      const href = suggestionHref(suggestion);
                      const detail =
                        suggestion.kind === "vendor"
                          ? "Shop"
                          : suggestion.kind === "category"
                            ? "Category"
                            : suggestion.vendorName || "Item";
                      return (
                        <Link
                          key={`${suggestion.kind}-${suggestion.id}`}
                          id={`hero-suggestion-${index}`}
                          role="option"
                          aria-selected={index === activeIndex}
                          href={href || `/search?q=${encodeURIComponent(suggestion.title)}`}
                          className={`flex items-center gap-3 px-3 py-2 ${
                            index === activeIndex ? "bg-slate-100" : "hover:bg-slate-50"
                          }`}
                          onMouseEnter={() => setActiveIndex(index)}
                          onClick={() => setOpen(false)}
                        >
                          {suggestion.image ? (
                            <span
                              className={`relative h-10 w-10 shrink-0 overflow-hidden bg-slate-50 ${
                                suggestion.kind === "vendor" ? "rounded-full" : "rounded-lg"
                              }`}
                            >
                              <Image
                                alt=""
                                src={suggestion.image}
                                fill
                                sizes="40px"
                                className="object-contain p-0.5"
                              />
                            </span>
                          ) : (
                            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-slate-100">
                              <Search aria-hidden className="h-4 w-4 text-slate-400" />
                            </span>
                          )}
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium text-slate-900">
                              {suggestion.title}
                            </span>
                            <span className="block truncate text-xs text-slate-500">{detail}</span>
                          </span>
                          {typeof suggestion.priceCents === "number" ? (
                            <span className="shrink-0 text-sm font-semibold text-slate-900">
                              {formatZAR(suggestion.priceCents)}
                            </span>
                          ) : null}
                        </Link>
                      );
                    })}
                    <Link
                      href={`/search?q=${encodeURIComponent(q.trim())}`}
                      className="flex items-center gap-2 border-t border-slate-100 px-3 py-3 text-sm font-semibold text-lethela-primary hover:bg-slate-50"
                      onClick={() => setOpen(false)}
                    >
                      <Search aria-hidden className="h-4 w-4" />
                      <span>
                        See all results for &ldquo;{q.trim()}&rdquo;
                        {hiddenLiquor > 0 ? (
                          <span className="block text-xs font-normal text-slate-500">
                            Includes 18+ drinks, shown after you confirm your age
                          </span>
                        ) : null}
                      </span>
                    </Link>
                  </div>
                ) : null}
              </div>

              <Button
                type="button"
                onClick={startListening}
                disabled={!voiceSupported}
                variant="ghost"
                className={`h-11 w-11 shrink-0 rounded-xl p-0 text-slate-500 hover:bg-slate-100 hover:text-slate-900 ${listening ? "bg-slate-100 text-lethela-primary" : ""}`}
                aria-label="Voice search"
                title="Voice search"
              >
                <Mic className="h-4 w-4" />
              </Button>
              <Button
                type="submit"
                disabled={loading}
                className="press h-11 shrink-0 rounded-xl bg-lethela-primary px-5 font-semibold text-white hover:bg-lethela-primary/90 disabled:opacity-60 md:px-7"
                aria-label="Search"
              >
                {loading ? "Searching..." : "Search"}
              </Button>
            </form>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-100 px-4 py-3 text-sm">
              <MapPin aria-hidden className="h-4 w-4 shrink-0 text-lethela-primary" />
              <span className="min-w-0 flex-1 basis-[calc(100%-1.75rem)] break-words text-slate-600 sm:basis-0">
                {activeArea ? (
                  <>
                    Delivering to{" "}
                    <strong className="font-semibold text-slate-900">{activeArea}</strong>
                  </>
                ) : (
                  "Add your address to see stores near you"
                )}
              </span>
              <span className="ml-7 flex items-center gap-4 sm:ml-0">
                <button
                  type="button"
                  className="inline-flex min-h-11 items-center font-semibold text-lethela-primary hover:underline"
                  onClick={() => {
                    setLocationNotice(null);
                    setShowLocationPicker((value) => !value);
                  }}
                >
                  {activeArea ? "Change address" : "Enter address"}
                </button>
                <button
                  type="button"
                  className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-slate-700 hover:text-slate-900 disabled:opacity-60"
                  onClick={() => void handleUseCurrentLocation()}
                  disabled={locationLoading}
                >
                  <Navigation aria-hidden className="h-3.5 w-3.5" />
                  {locationLoading ? "Finding you…" : "Use my location"}
                </button>
              </span>
            </div>
          </div>
          {showLocationPicker ? (
            <div className="mt-3 flex w-full justify-center">
              <LocationPicker
                onSaved={(savedSuburb, note) => {
                  setActiveArea(savedSuburb);
                  setLocationNotice(note);
                  setShowLocationPicker(false);
                }}
              />
            </div>
          ) : null}
          {locationNotice ? (
            <p role="status" className="mt-3 max-w-xl text-center text-sm leading-6 text-slate-600">
              {locationNotice}
            </p>
          ) : null}

          {searchNotice ? (
            <p className="mt-4 text-center text-sm text-slate-500">{searchNotice}</p>
          ) : null}
          <HeroShowcase main={placements.main} side={placements.side} hasLiquor={hasLiquor} />
        </div>
      </div>
    </section>
  );
}
