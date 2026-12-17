"use client";

import { useSyncExternalStore } from "react";
import Image from "next/image";
import Link from "next/link";
import type { Vendor } from "@/types";
import { isStoreOpenNow } from "@/lib/store-availability";
import { recordVendorClick } from "@/lib/tracking";

export default function VendorCard({ v }: { v: Vendor }) {
  const hasRating = v.rating != null && (v.reviewCount ?? 0) > 0;
  const isOpen = useOpenNow(v);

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
      className="lift-card group snap-start overflow-hidden rounded-2xl border border-white/10 bg-lethela-secondary"
    >
      <div className="relative aspect-[16/10] overflow-hidden">
        {v.hasCover === false ? (
          // No cover photo: a branded panel with the store's logo, never a stock photo of
          // food the store may not sell.
          <div className="absolute inset-0 flex items-center justify-center store-panel">
            <StoreLogo v={v} size="lg" />
          </div>
        ) : (
          <>
            <Image
              src={v.cover}
              alt={v.name}
              fill
              sizes="(min-width:1024px) 33vw, 50vw"
              className="card-photo object-cover"
              priority={false}
            />
            <div className="absolute bottom-3 left-3">
              <StoreLogo v={v} size="sm" />
            </div>
          </>
        )}
        {v.badge ? (
          <div className="absolute right-3 top-3 rounded-full bg-lethela-primary px-3 py-1 text-xs font-semibold">
            {v.badge}
          </div>
        ) : null}
      </div>

      <div className="p-4">
        <div className="flex items-center justify-between gap-3">
          <h3 className="truncate text-lg font-semibold">{v.name}</h3>
          {hasRating ? (
            <div className="flex shrink-0 items-center gap-1 text-sm">
              <Star className="h-4 w-4" />
              <span>{v.rating!.toFixed(1)}</span>
            </div>
          ) : (
            <span className="shrink-0 rounded-full border border-white/15 px-2 py-1 text-xs text-white/75">
              New vendor
            </span>
          )}
        </div>

        <p className="mt-1 truncate text-sm text-white/70">
          {[v.storeType || v.cuisines[0] || "Local vendor", v.area].filter(Boolean).join(" · ")}
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-white/80">
          <span
            className={
              isOpen
                ? "rounded-md bg-emerald-400/15 px-2 py-1 text-emerald-100"
                : "rounded-md bg-white/10 px-2 py-1 text-white/70"
            }
          >
            {isOpen ? "Open" : "Closed"}
          </span>
          <span className="rounded-md bg-white/10 px-2 py-1">{v.eta}</span>
          <span className="rounded-md bg-white/10 px-2 py-1">Delivery by Lethela</span>
          {!hasRating ? (
            <span className="rounded-md bg-white/10 px-2 py-1">No ratings yet</span>
          ) : null}
        </div>
        <div className="mt-3 text-sm text-white/80">View menu {"->"}</div>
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
function StoreLogo({ v, size }: { v: Vendor; size: "sm" | "lg" }) {
  const box =
    size === "lg"
      ? "h-24 w-24 rounded-2xl text-3xl"
      : "h-14 w-14 rounded-xl text-lg ring-2 ring-lethela-secondary";
  if (v.logo) {
    return (
      <div className={`relative overflow-hidden bg-white shadow-lg ${box}`}>
        <Image
          src={v.logo}
          alt={`${v.name} logo`}
          fill
          sizes={size === "lg" ? "96px" : "56px"}
          className="object-contain p-1.5"
        />
      </div>
    );
  }
  return (
    <div
      aria-hidden="true"
      className={`flex items-center justify-center bg-lethela-primary font-bold tracking-wide text-white shadow-lg ${box}`}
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
function useOpenNow(v: Vendor) {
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
