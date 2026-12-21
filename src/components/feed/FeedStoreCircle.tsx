"use client";

import Image from "next/image";
import Link from "next/link";
import type { Vendor } from "@/types";
import { useOpenNow } from "@/components/VendorCard";
import { recordVendorClick } from "@/lib/tracking";

function initials(name: string) {
  const words = name
    .replace(/[^\p{L}\p{N} ]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
  return (
    words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? "L").slice(0, 2)
  ).toUpperCase();
}

/**
 * A shop as a round logo. The ring tells you at a glance whether it is open (green) or closed
 * (grey), and the line under the name gives the delivery time, so customers can pick a shop
 * without opening it. Delivery fees stay off public pages (see /ai.txt).
 */
export default function FeedStoreCircle({ v, distance }: { v: Vendor; distance?: string }) {
  const isOpen = useOpenNow(v);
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
      className="group flex w-[6.5rem] shrink-0 snap-start flex-col items-center text-center sm:w-32"
      aria-label={`${v.name}, ${isOpen ? "open now" : "closed now"}${distance ? `, ${distance} away` : ""}${v.eta ? `, ${v.eta}` : ""}`}
    >
      <span
        className={`relative grid h-24 w-24 place-items-center rounded-full p-[3px] transition group-hover:scale-[1.03] sm:h-28 sm:w-28 ${
          isOpen ? "bg-emerald-500" : "bg-slate-200"
        }`}
      >
        <span className="relative grid h-full w-full place-items-center overflow-hidden rounded-full bg-white ring-2 ring-white">
          {v.logo ? (
            <Image
              src={v.logo}
              alt=""
              fill
              sizes="112px"
              className={`object-contain p-2 ${isOpen ? "" : "grayscale"}`}
            />
          ) : (
            <span className="text-2xl font-bold text-lethela-primary">{initials(v.name)}</span>
          )}
        </span>
        {v.badge ? (
          <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-lethela-primary shadow ring-1 ring-slate-200">
            {v.badge}
          </span>
        ) : null}
      </span>
      <span className="mt-2 w-full truncate text-sm font-semibold text-slate-900 group-hover:underline">
        {v.name}
      </span>
      <span className="w-full truncate text-xs text-slate-500">
        <span className={isOpen ? "font-medium text-emerald-700" : undefined}>
          {isOpen ? "Open" : "Closed"}
        </span>
        {v.eta ? ` · ${v.eta}` : kind ? ` · ${kind}` : null}
      </span>
      {distance ? (
        <span className="w-full truncate text-xs text-slate-500">{distance} away</span>
      ) : null}
    </Link>
  );
}
