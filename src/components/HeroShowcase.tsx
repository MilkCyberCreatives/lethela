"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import campaignHeroImage from "../../public/ads/lethela-house-campaign.webp";
import type { HeroPlacement } from "@/lib/hero-placements";

type Slide =
  | { kind: "paid"; placement: HeroPlacement }
  | {
      kind: "house";
      id: string;
      href: string;
      headline: string;
      line: string;
      cta: string;
      image?: StaticImageData;
      tone: string;
    };

const ROTATE_MS = 6000;

// Lethela's own cards fill the spots nobody has paid for: one welcomes customers, the other sells
// the space to vendors. They are never marked "Sponsored".
const HOUSE_MAIN: Slide[] = [
  {
    kind: "house",
    id: "house-welcome",
    href: "#vendors-near-you",
    headline: "Kasi favourites, delivered by riders from your area",
    line: "KoTa, chicken, groceries and cold drinks from local shops.",
    cta: "See shops near you",
    image: campaignHeroImage,
    tone: "bg-lethela-secondary text-white",
  },
  {
    kind: "house",
    id: "house-advertise",
    href: "/advertise",
    headline: "Your shop could be here",
    line: "Put your specials in front of every customer who opens Lethela.",
    cta: "Advertise on Lethela",
    tone: "bg-lethela-primary text-white",
  },
];

const HOUSE_SIDE: Slide[] = [
  {
    kind: "house",
    id: "house-liquor",
    href: "/categories/liquor",
    headline: "Cold drinks, 18+",
    line: "From a licensed store. ID checked at the door.",
    cta: "Shop drinks",
    tone: "bg-lethela-secondary text-white",
  },
  {
    kind: "house",
    id: "house-advertise-side",
    href: "/advertise",
    headline: "Advertise here",
    line: "Book this spot for your shop.",
    cta: "See prices",
    tone: "bg-[#FCE8EA] text-slate-900",
  },
];

function slideKey(slide: Slide) {
  return slide.kind === "paid" ? slide.placement.id : slide.id;
}

function SponsoredTag() {
  return (
    <span className="absolute right-3 top-3 z-10 rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-semibold text-slate-700 shadow-sm">
      Sponsored
    </span>
  );
}

function PaidCard({ placement, size }: { placement: HeroPlacement; size: "main" | "side" }) {
  const big = size === "main";
  return (
    <Link
      href={`/vendors/${placement.vendorSlug}`}
      className="group relative flex h-full w-full overflow-hidden rounded-3xl text-slate-900"
      style={{ backgroundColor: placement.background || "#F3F4F6" }}
      aria-label={`Sponsored: ${placement.vendorName}. ${placement.headline}`}
    >
      <SponsoredTag />
      <span
        className={`relative z-[1] flex flex-col justify-center ${big ? "w-[58%] p-5 sm:p-8" : "w-[60%] p-4"}`}
      >
        <span className="text-xs font-semibold opacity-70 sm:text-sm">{placement.vendorName}</span>
        <span
          className={`mt-1 font-extrabold leading-[1.05] tracking-[-0.02em] ${big ? "text-2xl sm:text-4xl" : "text-lg"}`}
        >
          {placement.headline}
        </span>
        {placement.line ? (
          <span className={`mt-2 opacity-80 ${big ? "text-sm sm:text-base" : "text-xs"}`}>
            {placement.line}
          </span>
        ) : null}
        {big ? (
          <span className="mt-4 inline-flex min-h-10 w-fit items-center rounded-full bg-lethela-primary px-5 text-sm font-semibold text-white">
            {placement.cta || "Order now"}
          </span>
        ) : null}
      </span>
      <span className="absolute inset-y-0 right-0 w-[46%]">
        <Image
          src={placement.image}
          alt=""
          fill
          sizes={big ? "(min-width:1024px) 30vw, 46vw" : "(min-width:1024px) 15vw, 25vw"}
          className="object-contain p-2 transition-transform duration-300 group-hover:scale-[1.03]"
        />
      </span>
    </Link>
  );
}

function HouseCard({
  slide,
  size,
}: {
  slide: Extract<Slide, { kind: "house" }>;
  size: "main" | "side";
}) {
  const big = size === "main";
  return (
    <Link
      href={slide.href}
      className={`group relative flex h-full w-full flex-col justify-end overflow-hidden rounded-3xl ${big ? "p-5 sm:p-8" : "p-4"} ${slide.tone}`}
    >
      {slide.image ? (
        <>
          <Image
            src={slide.image}
            alt="A Lethela rider presenting a branded delivery box filled with local favourites"
            fill
            preload
            sizes="(min-width:1024px) 62vw, 100vw"
            quality={70}
            className="object-cover object-[70%_30%]"
          />
          <span
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[#080B27] via-[#080B27]/70 to-transparent"
          />
        </>
      ) : null}
      <span className={`relative ${big ? "max-w-md" : ""}`}>
        <span
          className={`block font-extrabold leading-[1.05] tracking-[-0.02em] ${big ? "text-2xl sm:text-4xl" : "text-lg"}`}
        >
          {slide.headline}
        </span>
        <span className={`mt-2 block opacity-85 ${big ? "text-sm sm:text-base" : "text-xs"}`}>
          {slide.line}
        </span>
        {big ? (
          <span className="mt-4 inline-flex min-h-10 w-fit items-center rounded-full bg-white px-5 text-sm font-semibold text-slate-900">
            {slide.cta}
          </span>
        ) : (
          <span className="mt-2 inline-block text-xs font-semibold underline underline-offset-2">
            {slide.cta}
          </span>
        )}
      </span>
    </Link>
  );
}

function Card({ slide, size }: { slide: Slide; size: "main" | "side" }) {
  return slide.kind === "paid" ? (
    <PaidCard placement={slide.placement} size={size} />
  ) : (
    <HouseCard slide={slide} size={size} />
  );
}

/**
 * The money-making top of the home page: a rotating main slider and two side tiles. Paid vendor
 * spots come first and are marked "Sponsored"; Lethela's own cards fill whatever is unsold.
 */
export default function HeroShowcase({
  main,
  side,
  hasLiquor,
}: {
  main: HeroPlacement[];
  side: HeroPlacement[];
  /** A licensed store has drinks to sell; without one the drinks card would open an empty page. */
  hasLiquor: boolean;
}) {
  const slides: Slide[] = [
    ...main.map((placement) => ({ kind: "paid" as const, placement })),
    ...HOUSE_MAIN,
  ];
  const tiles: Slide[] = [
    ...side.map((placement) => ({ kind: "paid" as const, placement })),
    ...HOUSE_SIDE.filter((slide) => hasLiquor || slideKey(slide) !== "house-liquor"),
  ].slice(0, 2);

  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const goTo = useCallback((next: number) => {
    const node = track.current;
    if (!node) return;
    const count = node.children.length;
    const target = ((next % count) + count) % count;
    node.scrollTo({ left: target * node.clientWidth, behavior: "smooth" });
  }, []);

  useEffect(() => {
    const node = track.current;
    if (!node) return;
    const onScroll = () => setIndex(Math.round(node.scrollLeft / Math.max(1, node.clientWidth)));
    node.addEventListener("scroll", onScroll, { passive: true });
    return () => node.removeEventListener("scroll", onScroll);
  }, []);

  // Rotate on its own, but never for people who ask for less motion, and never while someone is
  // reading or using the slider.
  useEffect(() => {
    if (paused || slides.length < 2) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") goTo(index + 1);
    }, ROTATE_MS);
    return () => window.clearInterval(timer);
  }, [goTo, index, paused, slides.length]);

  return (
    // minmax(0, …) columns everywhere: an "auto" column grows to the slider's widest content and
    // made the page 10 px wider than a 320 px phone.
    <div className="mt-5 grid w-full grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
      <div
        className="relative min-w-0"
        role="region"
        aria-roledescription="carousel"
        aria-label="Featured on Lethela"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocusCapture={() => setPaused(true)}
        onBlurCapture={() => setPaused(false)}
        onTouchStart={() => setPaused(true)}
      >
        <div
          ref={track}
          className="no-scrollbar flex h-56 snap-x snap-mandatory overflow-x-auto rounded-3xl sm:h-72 lg:h-[20rem]"
        >
          {slides.map((slide, slideIndex) => (
            <div
              key={slideKey(slide)}
              className="h-full w-full shrink-0 snap-start"
              role="group"
              aria-roledescription="slide"
              aria-label={`${slideIndex + 1} of ${slides.length}`}
            >
              <Card slide={slide} size="main" />
            </div>
          ))}
        </div>
        {slides.length > 1 ? (
          <div className="absolute bottom-3 right-3 z-10 flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Previous"
              onClick={() => goTo(index - 1)}
              className="hidden h-9 w-9 place-items-center rounded-full bg-white/90 text-slate-900 shadow hover:bg-white sm:grid"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="flex items-center rounded-full bg-black/25">
              {slides.map((slide, dot) => (
                <button
                  key={slideKey(slide)}
                  type="button"
                  aria-label={`Show slide ${dot + 1}`}
                  aria-current={dot === index}
                  onClick={() => goTo(dot)}
                  className="grid h-11 w-11 place-items-center"
                >
                  <span
                    aria-hidden="true"
                    className={`block h-2 rounded-full transition-all ${dot === index ? "w-5 bg-white" : "w-2 bg-white/60"}`}
                  />
                </button>
              ))}
            </div>
            <button
              type="button"
              aria-label="Next"
              onClick={() => goTo(index + 1)}
              className="hidden h-9 w-9 place-items-center rounded-full bg-white/90 text-slate-900 shadow hover:bg-white sm:grid"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </div>

      {/* minmax(0,1fr) lets the tiles shrink on a 320 px phone instead of widening the page. */}
      <div
        className={`grid gap-3 lg:grid-cols-1 ${tiles.length > 1 ? "grid-cols-[repeat(2,minmax(0,1fr))] lg:grid-rows-2" : "grid-cols-[minmax(0,1fr)]"}`}
      >
        {tiles.map((tile) => (
          <div key={slideKey(tile)} className="h-36 min-w-0 sm:h-44 lg:h-auto">
            <Card slide={tile} size="side" />
          </div>
        ))}
      </div>
    </div>
  );
}
