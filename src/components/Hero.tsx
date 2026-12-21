"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Bike,
  Clock,
  MapPin,
  Mic,
  Navigation,
  Search,
  ShieldCheck,
} from "lucide-react";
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

// One tap from the hero to what people order most in the kasi.
const QUICK_PICKS = [
  { label: "KoTa", href: "/categories/kota" },
  { label: "Chicken", href: "/categories/chicken" },
  { label: "Groceries", href: "/categories/groceries" },
  { label: "Cold drinks", href: "/categories/drinks" },
  { label: "Snacks", href: "/categories/snacks" },
];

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

  const [headlineLead, launchAccent] = splitHeadline(launchStatus.headline);
  // A concrete promise sells better than "fast": when a store is open now, the headline gives its
  // real delivery time. Nothing here is claimed that the live data does not show.
  const spotlightOpen = useOpenNow(spotlight ?? { isOpen: false });
  const liveEta =
    spotlight && spotlightOpen && spotlight.eta ? spotlight.eta.replace("-", "–") : null;
  const headlineAccent = liveEta ? `at your door in ${liveEta}.` : launchAccent;
  const eyebrow =
    spotlight && spotlightOpen && spotlight.area
      ? `Open now in ${spotlight.area}`
      : launchStatus.eyebrow;

  return (
    // No `overflow-hidden` here: the image and gradient are
    // bounded to the section box, and clipping the section would cut off the
    // search autocomplete where it floats past the hero edge.
    <section className="relative flex flex-1 items-center bg-white text-slate-900">
      {/* White hero: the photo sits in a rounded panel on the right from tablets up, and is
      left out on phones so the categories stay in view on the first screen. */}
      <div className="pointer-events-none absolute inset-y-6 right-4 z-0 hidden w-[44%] overflow-hidden rounded-3xl md:block lg:inset-y-8 xl:right-[max(1rem,calc((100vw-80rem)/2))]">
        <Image
          src={campaignHeroImage}
          alt="A Lethela rider presenting a branded delivery box filled with local favourites"
          fill
          preload
          sizes="(min-width:768px) 44vw, 1px"
          quality={72}
          className="object-cover object-[70%_center]"
        />
      </div>

      <div className="relative z-10 container w-full py-8 md:py-12">
        <div className="flex max-w-[46rem] flex-col items-start text-left md:max-w-[52%]">
          <p className="flex items-center gap-2.5 text-sm font-medium text-slate-600">
            <span aria-hidden="true" className="relative flex h-2 w-2 shrink-0">
              <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-60 motion-safe:animate-ping" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            {eyebrow}
          </p>
          <h1 className="mt-4 text-[2.4rem] font-extrabold leading-[1.02] tracking-[-0.035em] sm:text-6xl md:text-[3.5rem] lg:text-[4.25rem]">
            {headlineLead}
            {headlineAccent ? (
              <>
                <br />
                <span className="relative inline-block text-lethela-primary">
                  {headlineAccent}
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 300 14"
                    preserveAspectRatio="none"
                    className="hero-underline absolute -bottom-2 left-0 h-3 w-full md:-bottom-3 md:h-4"
                  >
                    <path
                      d="M3 10 C 70 3, 170 1, 297 7"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="5"
                      strokeLinecap="round"
                    />
                  </svg>
                </span>
              </>
            ) : null}
          </h1>
          <p className="mt-5 max-w-md text-[15px] leading-6 text-slate-600 md:mt-7 md:text-lg md:leading-8">
            {launchStatus.description}
          </p>

          <div
            className="relative z-40 mt-6 w-full max-w-xl md:mt-9 rounded-2xl bg-white text-slate-900 shadow-[0_12px_40px_-12px_rgba(15,23,42,0.25)] ring-1 ring-slate-200"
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
          <nav
            aria-label="Popular right now"
            className="mt-4 flex w-full max-w-xl flex-wrap items-center gap-2"
          >
            <span className="text-sm font-medium text-slate-500">Popular:</span>
            {QUICK_PICKS.map((pick) => (
              <Link
                key={pick.href}
                href={pick.href}
                className="inline-flex min-h-9 items-center rounded-full border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-800 transition hover:border-lethela-primary hover:text-lethela-primary"
              >
                {pick.label}
              </Link>
            ))}
          </nav>

          <ul className="mt-6 hidden w-full max-w-xl gap-x-6 gap-y-2.5 text-sm text-slate-700 sm:grid sm:grid-cols-3">
            {liveEta ? (
              <li className="flex items-center gap-2">
                <Clock aria-hidden className="h-4 w-4 shrink-0 text-lethela-primary" />
                <span>
                  <strong className="font-semibold text-slate-900">{liveEta}</strong> to your door
                </span>
              </li>
            ) : null}
            <li className="flex items-center gap-2">
              <Bike aria-hidden className="h-4 w-4 shrink-0 text-lethela-primary" />
              <span>Local riders keep every tip</span>
            </li>
            <li className="flex items-center gap-2">
              <ShieldCheck aria-hidden className="h-4 w-4 shrink-0 text-lethela-primary" />
              <span>Secure online payment</span>
            </li>
          </ul>
          {showLocationPicker ? (
            <div className="mt-3 w-full">
              <LocationPicker
                onSaved={(savedSuburb) => {
                  setLocationNotice(`Showing options for ${savedSuburb}.`);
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
        </div>
      </div>
      {spotlight ? <SpotlightCard vendor={spotlight} /> : null}
    </section>
  );
}

// "Township favourites, delivered fast." -> the part after the comma gets the red accent.
function splitHeadline(headline: string): [string, string | null] {
  const index = headline.indexOf(",");
  if (index < 0) return [headline, null];
  return [headline.slice(0, index + 1), headline.slice(index + 1).trim()];
}

// A real store that customers can open right now, floating over the photo on large screens.
function SpotlightCard({ vendor }: { vendor: HeroSpotlight }) {
  const isOpen = useOpenNow(vendor);
  const storeType = vendor.storeType && vendor.storeType !== "Other" ? vendor.storeType : null;
  const subtitle = [storeType, vendor.area].filter(Boolean).join(" · ");
  return (
    <Link
      href={`/vendors/${vendor.slug}`}
      className="hero-spotlight group absolute bottom-12 right-10 z-20 hidden w-80 items-center gap-4 rounded-2xl border border-slate-200 bg-white/95 p-4 text-slate-900 shadow-xl backdrop-blur-md transition-colors hover:bg-white lg:flex xl:right-[max(2rem,calc((100vw-80rem)/2))]"
    >
      <span className="relative grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-white text-lg font-bold text-lethela-primary ring-1 ring-slate-200">
        {vendor.logo ? (
          <Image src={vendor.logo} alt="" fill sizes="56px" className="object-contain p-1.5" />
        ) : (
          vendor.name.trim().charAt(0).toUpperCase()
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
          Featured store
        </span>
        <span className="mt-0.5 block truncate text-base font-semibold">{vendor.name}</span>
        <span className="mt-1 flex items-center gap-2 text-xs text-slate-500">
          <span
            aria-hidden
            className={`h-1.5 w-1.5 rounded-full ${isOpen ? "bg-emerald-500" : "bg-slate-300"}`}
          />
          {[isOpen ? "Open now" : "Closed", vendor.eta || subtitle].filter(Boolean).join(" · ")}
        </span>
      </span>
      <ArrowRight
        aria-hidden
        className="h-4 w-4 shrink-0 text-lethela-primary transition-transform group-hover:translate-x-1"
      />
    </Link>
  );
}
