"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

type FeaturedVendor = {
  slug: string;
  name: string;
  tagline: string;
  img: string;
  ctaLabel?: string;
};

const FEATURED_VENDORS: FeaturedVendor[] = [
  {
    slug: "hello-tomato",
    name: "Hello Tomato",
    tagline: "Open now / Delivery available",
    img: "/vendors/grill.jpg",
    ctaLabel: "Order now",
  },
  {
    slug: "bento",
    name: "Bento",
    tagline: "Open now / Delivery available",
    img: "/vendors/sushi.jpg",
    ctaLabel: "Order now",
  },
  {
    slug: "spice-route",
    name: "Spice Route",
    tagline: "Open now / Delivery available",
    img: "/vendors/curry.jpg",
    ctaLabel: "Order now",
  },
  {
    slug: "bento",
    name: "Bento Favourites",
    tagline: "Fresh picks / Fast local delivery",
    img: "/vendors/vegan.jpg",
    ctaLabel: "View menu",
  },
];

export default function VendorCarousel() {
  const trackRef = useRef<HTMLDivElement | null>(null);

  const scrollByAmount = (dx: number) => {
    if (!trackRef.current) return;
    trackRef.current.scrollBy({ left: dx, behavior: "smooth" });
  };

  useEffect(() => {
    const interval = setInterval(() => {
      if (!trackRef.current) return;
      scrollByAmount(360);
    }, 4000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="relative">
      <button
        type="button"
        aria-label="Scroll left"
        onClick={() => scrollByAmount(-360)}
        className="absolute -left-3 top-1/2 z-10 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-slate-900 hover:bg-slate-100 md:flex"
      >
        <ChevronLeft className="h-5 w-5" />
      </button>

      <button
        type="button"
        aria-label="Scroll right"
        onClick={() => scrollByAmount(360)}
        className="absolute -right-3 top-1/2 z-10 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-slate-900 hover:bg-slate-100 md:flex"
      >
        <ChevronRight className="h-5 w-5" />
      </button>

      <div
        ref={trackRef}
        className="no-scrollbar flex snap-x snap-mandatory gap-4 overflow-x-auto pb-2 pr-4 md:pr-8"
      >
        {FEATURED_VENDORS.map((vendor) => (
          <Link
            key={vendor.slug}
            href={`/vendors/${vendor.slug}`}
            className="w-[320px] shrink-0 snap-start overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 transition-transform duration-200 hover:border-lethela-primary/60 md:w-[360px]"
          >
            <div className="relative h-[160px] w-full overflow-hidden bg-black/30">
              <Image
                src={vendor.img}
                alt={vendor.name}
                fill
                sizes="(min-width: 768px) 360px, 320px"
                className="object-cover"
              />
            </div>

            <div className="flex flex-col gap-3 p-4">
              <div className="text-base font-semibold leading-tight">{vendor.name}</div>
              <div className="text-xs text-slate-600">{vendor.tagline}</div>

              <div className="flex justify-end">
                <span className="rounded-md bg-lethela-primary px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90">
                  {vendor.ctaLabel ?? "View vendor"}
                </span>
              </div>
            </div>
          </Link>
        ))}
      </div>

      <div className="mt-3 flex w-full justify-end gap-2 md:hidden">
        <button
          type="button"
          aria-label="Scroll left"
          onClick={() => scrollByAmount(-320)}
          className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-slate-900"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <button
          type="button"
          aria-label="Scroll right"
          onClick={() => scrollByAmount(320)}
          className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-slate-900"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}
