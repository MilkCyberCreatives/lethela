"use client";

import { useSyncExternalStore } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Bike, Clock } from "lucide-react";
import type { Vendor } from "@/types";
import { isStoreOpenNow } from "@/lib/store-availability";
import { recordVendorClick } from "@/lib/tracking";

export default function VendorCard({ v }: { v: Vendor }) {
  const hasRating = v.rating != null && (v.reviewCount ?? 0) > 0;
  const isOpen = useOpenNow(v);
  const storeType = v.storeType && v.storeType !== "Other" ? v.storeType : null;
  const subtitle = [storeType || v.cuisines[0] || null, v.area].filter(Boolean).join(" · ");

  return (
    <Link
      href={`/vendors/${v.slug}`}
      onClick={() =>
        recordVendorClick(v.id, v.slug, {
          name: v.name,
          rating: v.rating ?? undefined,
          cuisines: v.cuisines,
        })
      }
      className="lift-card group flex snap-start flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0c1035]"
    >
      <div className="relative">
        <div className="relative aspect-[16/7] overflow-hidden">
          {v.hasCover === false ? (
            // No cover photo: a quiet branded panel, never a stock photo of food the store
            // may not sell.
            <div aria-hidden className="store-panel absolute inset-0" />
          ) : (
            <Image
              src={v.cover}
              alt=""
              fill
              sizes="(min-width:1024px) 33vw, 50vw"
              className="card-photo object-cover"
              priority={false}
            />
          )}
          {v.badge ? (
            <div className="absolute right-3 top-3 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-lethela-secondary">
              {v.badge}
            </div>
          ) : null}
        </div>
        <div className="absolute -bottom-8 left-5">
          <StoreLogo v={v} />
        </div>
      </div>

      <div className="flex flex-1 flex-col px-5 pb-5 pt-11">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="truncate text-lg font-semibold leading-tight">{v.name}</h3>
            {subtitle ? <p className="mt-1 truncate text-sm text-white/60">{subtitle}</p> : null}
          </div>
          {hasRating ? (
            <div className="flex shrink-0 items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-sm font-semibold">
              <Star className="h-3.5 w-3.5 text-amber-300" />
              <span>{v.rating!.toFixed(1)}</span>
            </div>
          ) : null}
        </div>

        <ul className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-white/75">
          <li className="flex items-center gap-1.5">
            <span
              aria-hidden
              className={`h-2 w-2 rounded-full ${isOpen ? "bg-emerald-400" : "bg-white/35"}`}
            />
            <span className={isOpen ? "font-medium text-emerald-200" : "text-white/60"}>
              {isOpen ? "Open now" : "Closed"}
            </span>
          </li>
          {v.eta ? (
            <li className="flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-white/45" />
              {v.eta}
            </li>
          ) : null}
          <li className="flex items-center gap-1.5">
            <Bike className="h-3.5 w-3.5 text-white/45" />
            Lethela delivery
          </li>
        </ul>

        <div className="mt-5 flex items-center justify-between border-t border-white/10 pt-4 text-sm font-semibold">
          <span>View store</span>
          <ArrowRight className="h-4 w-4 text-lethela-primary-bright transition-transform duration-200 group-hover:translate-x-1" />
        </div>
      </div>
    </Link>
  );
}

function initials(name: string) {
  const words = name
    .replace(/[^\p{L}\p{N} ]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
  return (
    words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? "L").slice(0, 2)
  ).toUpperCase();
}

// The store's logo on a white tile, or its initials when it has not uploaded one.
function StoreLogo({ v }: { v: Vendor }) {
  const box =
    "h-16 w-16 rounded-2xl ring-4 ring-[#0c1035] shadow-[0_8px_24px_-8px_rgba(0,0,0,0.6)]";
  if (v.logo) {
    return (
      <div className={`relative overflow-hidden bg-white ${box}`}>
        <Image
          src={v.logo}
          alt={`${v.name} logo`}
          fill
          sizes="64px"
          className="object-contain p-1.5"
        />
      </div>
    );
  }
  return (
    <div
      aria-hidden="true"
      className={`flex items-center justify-center bg-lethela-primary text-xl font-bold tracking-wide text-white ${box}`}
    >
      {initials(v.name)}
    </div>
  );
}

function subscribeToClock(onChange: () => void) {
  const timer = window.setInterval(onChange, 60_000);
  return () => window.clearInterval(timer);
}

// The homepage is cached for a few minutes, so the browser checks the trading hours again
// (in South African time) and keeps checking each minute. The first paint uses the server's answer.
export function useOpenNow(v: Pick<Vendor, "hours" | "isOpen" | "temporaryClosed">) {
  const serverValue = v.isOpen !== false;
  return useSyncExternalStore(
    subscribeToClock,
    () => (v.hours ? isStoreOpenNow(v.hours, { temporaryClosed: v.temporaryClosed }) : serverValue),
    () => serverValue,
  );
}

function Star(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z" />
    </svg>
  );
}
