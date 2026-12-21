"use client";

import Image from "next/image";
import Link from "next/link";
import type { Vendor } from "@/types";
import { useOpenNow } from "@/components/VendorCard";
import { recordVendorClick } from "@/lib/tracking";

/**
 * A delivery-app store card: wide cover photo, then the store name and one line with whether it is
 * open and how long delivery takes. Delivery fees are deliberately not shown here: Lethela shares
 * fees only with signed-in customers (see /ai.txt).
 */
export default function FeedStoreCard({ v }: { v: Vendor }) {
  const isOpen = useOpenNow(v);
  const hasRating = v.rating != null && (v.reviewCount ?? 0) > 0;
  const kind = v.storeType && v.storeType !== "Other" ? v.storeType : v.cuisines[0] || null;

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
      className="group block snap-start"
    >
      <div className="relative aspect-[16/9] overflow-hidden rounded-xl bg-slate-100">
        {v.hasCover === false ? (
          // No cover photo yet: the store's logo, large, on the brand panel, never stock food.
          <div aria-hidden className="store-panel absolute inset-0 grid place-items-center">
            {v.logo ? (
              <span className="relative h-20 w-20 overflow-hidden rounded-full bg-white ring-4 ring-white/20">
                <Image src={v.logo} alt="" fill sizes="80px" className="object-contain p-1.5" />
              </span>
            ) : (
              <span className="text-2xl font-bold tracking-wide text-white">{v.name}</span>
            )}
          </div>
        ) : (
          <Image
            src={v.cover}
            alt=""
            fill
            sizes="(min-width:1024px) 25vw, (min-width:640px) 45vw, 85vw"
            className={`card-photo object-cover ${isOpen ? "" : "opacity-60 grayscale-[35%]"}`}
          />
        )}
        {v.logo && v.hasCover !== false ? (
          <span className="absolute bottom-2 left-2 h-11 w-11 overflow-hidden rounded-full bg-white shadow ring-2 ring-white">
            <Image
              src={v.logo}
              alt={`${v.name} logo`}
              fill
              sizes="44px"
              className="object-contain p-1"
            />
          </span>
        ) : null}
        {v.badge ? (
          <span className="absolute left-2 top-2 rounded-md bg-lethela-primary px-2 py-1 text-xs font-semibold text-white">
            {v.badge}
          </span>
        ) : null}
        {!isOpen ? (
          <span className="absolute inset-x-0 bottom-0 bg-slate-900/75 py-1.5 text-center text-xs font-semibold text-white">
            Closed now · order when it opens
          </span>
        ) : null}
      </div>
      <div className="mt-2 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-base font-semibold text-slate-900 group-hover:underline">
            {v.name}
          </h3>
          <p className="mt-0.5 truncate text-sm text-slate-500">
            <span className={isOpen ? "font-medium text-emerald-700" : "text-slate-500"}>
              {isOpen ? "Open" : "Closed"}
            </span>
            {v.eta ? <> · {v.eta}</> : null}
            {kind ? <> · {kind}</> : null}
          </p>
        </div>
        {hasRating ? (
          <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-sm font-semibold text-slate-900">
            {v.rating!.toFixed(1)}
            <span aria-hidden="true"> ★</span>
          </span>
        ) : null}
      </div>
    </Link>
  );
}
