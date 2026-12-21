"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, MapPin, Mic, Navigation, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import campaignHeroImage from "../../public/ads/lethela-house-campaign.webp";
import { Button } from "@/components/ui/button";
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
import { useOpenNow } from "@/components/VendorCard";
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
  score: number;
  href?: string;
};

type SearchResult = {
  id: string;
  kind: "vendor" | "product" | "category";
  title: string;
  subtitle?: string;
  image?: string | null;
  slug?: string | null;
  vendor?: string | null;
  priceCents?: number;
  href?: string;
};

type SearchResponse = {
  ok?: boolean;
  results?: SearchResult[];
  error?: string;
};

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
}: HeroProps) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [resp, setResp] = useState<SearchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [searchNotice, setSearchNotice] = useState<string | null>(null);
  const [suggests, setSuggests] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const acRef = useRef<HTMLDivElement>(null);
  const blurTimeout = useRef<number | null>(null);
  const suggestionCache = useRef<Map<string, Suggestion[]>>(new Map());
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
      const response = await fetch("/api/ai/search", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ q: query }),
      });
      const data = (await response.json().catch(() => ({}))) as SearchResponse;
      setResp(response.ok ? data : { ok: false, error: data.error || "Search failed" });
    } catch {
      setResp({ ok: false, error: "Search failed" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const text = q.trim();
    if (text.length < 2) {
      setSuggests([]);
      setOpen(false);
      return;
    }

    const cacheKey = text.toLowerCase();
    const cached = suggestionCache.current.get(cacheKey);
    if (cached) {
      setSuggests(cached);
      setOpen(cached.length > 0);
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
        suggestionCache.current.set(cacheKey, results);
        setSuggests(results);
        setOpen(results.length > 0);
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
  const spotlightOpen = useOpenNow(spotlight ?? { isOpen: false });
  const liveEta =
    spotlight && spotlightOpen && spotlight.eta ? spotlight.eta.replace("-", "–") : null;
  const area = spotlight?.area || "Klipfontein View";

  return (
    // No `overflow-hidden` here: clipping the section would cut off the search autocomplete.
    <section className="relative bg-white text-slate-900" aria-labelledby="home-hero-title">
      <div className="container w-full pb-2 pt-5 md:pt-8">
        <div className="flex w-full flex-col items-start">
          <div className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <h1
              id="home-hero-title"
              className="text-[1.75rem] font-bold leading-tight tracking-[-0.02em] sm:text-[2.25rem]"
            >
              What can we bring you in {area}?
            </h1>
            {spotlight && spotlightOpen ? (
              <Link
                href={`/vendors/${spotlight.slug}`}
                className="inline-flex min-h-9 items-center gap-2 rounded-full bg-emerald-50 px-3 text-sm font-medium text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100"
              >
                <span aria-hidden="true" className="h-2 w-2 rounded-full bg-emerald-500" />
                {spotlight.name} is open
              </Link>
            ) : null}
          </div>
          <p className="sr-only">{launchStatus.description}</p>

          <div
            className="relative z-40 mt-4 w-full max-w-3xl rounded-2xl bg-white text-slate-900 shadow-[0_6px_24px_-10px_rgba(15,23,42,0.28)] ring-1 ring-slate-200"
            ref={acRef}
          >
            <form
              className="relative flex h-16 w-full items-center gap-1 rounded-t-2xl p-2 pl-4 focus-within:ring-2 focus-within:ring-inset focus-within:ring-lethela-primary/40"
              onSubmit={(event) => {
                event.preventDefault();
                setOpen(false);
                void runSearch();
              }}
              aria-label="AI search with autocomplete"
            >
              <Search aria-hidden className="pointer-events-none h-5 w-5 shrink-0 text-slate-400" />
              <div className="relative h-full flex-1">
                <Input
                  placeholder="Search kota, groceries, chicken, spaza shops..."
                  value={q}
                  onFocus={() => suggests.length > 0 && setOpen(true)}
                  onChange={(event) => setQ(event.target.value)}
                  onBlur={() => {
                    blurTimeout.current = window.setTimeout(() => setOpen(false), 120);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") setOpen(false);
                  }}
                  className="h-full border-0 bg-transparent px-2 text-base text-slate-900 shadow-none placeholder:text-slate-400 focus-visible:ring-0 focus-visible:ring-offset-0"
                  aria-label="AI search query"
                />
                {open && suggests.length > 0 ? (
                  <div
                    role="listbox"
                    className="absolute -left-10 right-0 top-full z-40 mt-3 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl sm:-right-40"
                    onMouseDown={(event) => event.preventDefault()}
                  >
                    {suggests.map((suggestion) => {
                      const href =
                        suggestion.href ||
                        (suggestion.kind === "vendor" && suggestion.slug
                          ? `/vendors/${suggestion.slug}`
                          : suggestion.slug
                            ? `/vendors/${suggestion.slug}`
                            : null);

                      const content = (
                        <>
                          {suggestion.image ? (
                            <div className="relative h-8 w-8 overflow-hidden rounded">
                              <Image
                                alt=""
                                src={suggestion.image}
                                fill
                                sizes="32px"
                                className="object-cover"
                              />
                            </div>
                          ) : (
                            <div className="h-8 w-8 rounded bg-slate-100" />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-medium">{suggestion.title}</div>
                            <div className="truncate text-[11px] text-slate-500">
                              {suggestion.kind === "vendor"
                                ? "Vendor"
                                : `Product${suggestion.vendorName ? ` - ${suggestion.vendorName}` : ""}`}
                            </div>
                          </div>
                          <span className="text-[10px] text-slate-400">
                            ~{(suggestion.score * 100).toFixed(0)}%
                          </span>
                        </>
                      );

                      return href ? (
                        <Link
                          key={`${suggestion.kind}-${suggestion.id}`}
                          href={href}
                          className="flex items-center gap-3 px-3 py-2 hover:bg-slate-50"
                          onClick={() => setOpen(false)}
                        >
                          {content}
                        </Link>
                      ) : (
                        <div
                          key={`${suggestion.kind}-${suggestion.id}`}
                          className="flex items-center gap-3 px-3 py-2 text-slate-700"
                        >
                          {content}
                        </div>
                      );
                    })}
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
              <span className="min-w-0 flex-1 basis-[calc(100%-1.75rem)] truncate text-slate-600 sm:basis-0">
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
                  className="font-semibold text-lethela-primary hover:underline"
                  onClick={() => {
                    setLocationNotice(null);
                    setShowLocationPicker((value) => !value);
                  }}
                >
                  {activeArea ? "Change address" : "Enter address"}
                </button>
                <button
                  type="button"
                  className="inline-flex items-center gap-1.5 font-semibold text-slate-700 hover:text-slate-900 disabled:opacity-60"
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
            <div className="mt-3 w-full">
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
            <p role="status" className="mt-3 max-w-xl text-sm leading-6 text-slate-600">
              {locationNotice}
            </p>
          ) : null}

          {searchNotice ? <p className="mt-4 text-sm text-slate-500">{searchNotice}</p> : null}
          {resp ? (
            <div className="mt-6 w-full max-w-2xl rounded-xl border border-slate-200 bg-white p-4 shadow-sm text-left text-sm">
              <div className="font-medium text-slate-600">Search results</div>
              {resp.ok && Array.isArray(resp.results) && resp.results.length > 0 ? (
                <div className="mt-3 grid gap-3">
                  {resp.results.slice(0, 4).map((result) => {
                    const href =
                      result.href || (result.slug ? `/vendors/${result.slug}` : "/search");
                    return (
                      <Link
                        key={`${result.kind}-${result.id}`}
                        href={href}
                        className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 transition-colors hover:border-slate-300"
                      >
                        <div className="text-sm font-medium text-slate-900">{result.title}</div>
                        <div className="mt-1 text-xs text-slate-500">
                          {result.subtitle ||
                            result.vendor ||
                            (result.kind === "vendor" ? "Vendor" : "Product")}
                        </div>
                        {typeof result.priceCents === "number" ? (
                          <div className="mt-2 text-xs font-medium text-slate-600">
                            {formatZAR(result.priceCents)}
                          </div>
                        ) : null}
                      </Link>
                    );
                  })}
                </div>
              ) : (
                <p className="mt-2 text-xs text-slate-600">
                  {resp.error || "No matching options found yet."}
                </p>
              )}
              {resp.ok ? (
                <Link
                  href={`/search?q=${encodeURIComponent(q.trim())}`}
                  className="mt-3 inline-flex text-xs underline"
                >
                  View full results
                </Link>
              ) : null}
            </div>
          ) : null}

          <ShopWindow spotlight={spotlight} open={spotlightOpen} eta={liveEta} />
        </div>
      </div>
    </section>
  );
}

type WindowCard = { href: string; title: string; line: string; tone: string };

// The shop window: one swipeable row the way a delivery app opens. The first card is the store
// that is open now, on the Lethela rider photo; the rest send people to what they can order
// today. Every card links to something real.
function ShopWindow({
  spotlight,
  open,
  eta,
}: {
  spotlight: HeroSpotlight | null;
  open: boolean;
  eta: string | null;
}) {
  const lead = spotlight
    ? {
        href: `/vendors/${spotlight.slug}`,
        title: spotlight.name,
        line: open
          ? eta
            ? `Open now and at your door in ${eta}`
            : "Open now"
          : "Closed right now. Browse and order when it opens.",
        action: `Order from ${spotlight.name}`,
      }
    : {
        href: "#vendors-near-you",
        title: "Shops near you",
        line: "Local shops, delivered by riders from your area",
        action: "See shops",
      };
  const cards: WindowCard[] = [
    {
      href: "/categories/liquor",
      title: "Cold drinks, 18+",
      line: "Beer, cider and spirits from a licensed store. ID checked at the door.",
      tone: "bg-lethela-secondary text-white",
    },
    {
      href: "/categories/groceries",
      title: "Snacks and groceries",
      line: "Chips, cooldrinks and daily basics without the trip to the shop.",
      tone: "bg-[#FCE8EA] text-slate-900",
    },
    {
      href: "/rider",
      title: "Ride with Lethela",
      line: "Deliver in your own area and keep every tip.",
      tone: "bg-slate-100 text-slate-900",
    },
  ];

  return (
    <div className="no-scrollbar -mx-4 mt-5 flex w-[calc(100%+2rem)] snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-4 px-4 pb-2 md:mx-0 md:w-full md:scroll-px-0 md:px-0">
      <Link
        href={lead.href}
        className="group relative flex h-48 w-[86%] shrink-0 snap-start flex-col justify-end overflow-hidden rounded-3xl bg-lethela-secondary p-5 text-white sm:h-56 sm:w-[62%] lg:w-[48%]"
      >
        <Image
          src={campaignHeroImage}
          alt="A Lethela rider presenting a branded delivery box filled with local favourites"
          fill
          preload
          sizes="(min-width:1024px) 48vw, (min-width:640px) 62vw, 86vw"
          quality={70}
          className="object-cover object-[70%_30%] transition-transform duration-300 group-hover:scale-[1.02]"
        />
        <span
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#080B27] via-[#080B27]/55 to-transparent"
        />
        <span className="relative flex items-center gap-3">
          {spotlight?.logo ? (
            <span className="relative h-11 w-11 shrink-0 overflow-hidden rounded-full bg-white">
              <Image src={spotlight.logo} alt="" fill sizes="44px" className="object-contain p-1" />
            </span>
          ) : null}
          <span className="min-w-0">
            <span className="block truncate text-xl font-bold sm:text-2xl">{lead.title}</span>
            <span className="mt-0.5 flex items-center gap-2 text-sm text-white/85">
              {spotlight ? (
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 shrink-0 rounded-full ${open ? "bg-emerald-400" : "bg-white/40"}`}
                />
              ) : null}
              {lead.line}
            </span>
          </span>
        </span>
        <span className="relative mt-4 inline-flex min-h-10 w-fit items-center gap-1.5 rounded-full bg-white px-4 text-sm font-semibold text-slate-900">
          {lead.action}
          <ArrowRight aria-hidden className="h-4 w-4 text-lethela-primary" />
        </span>
      </Link>
      {cards.map((card) => (
        <Link
          key={card.href}
          href={card.href}
          className={`flex h-48 w-[70%] shrink-0 snap-start flex-col justify-between rounded-3xl p-5 sm:h-56 sm:w-[40%] lg:w-[calc((52%-1.5rem)/3)] ${card.tone}`}
        >
          <span className="text-lg font-bold leading-snug">{card.title}</span>
          <span className="text-sm leading-6 opacity-80">{card.line}</span>
        </Link>
      ))}
    </div>
  );
}
