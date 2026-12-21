"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { MapPin } from "lucide-react";
import FeedStoreCircle from "@/components/feed/FeedStoreCircle";
import { readPreferredLocation, type PreferredLocation } from "@/lib/location-preference";
import { formatDistance, rankShopsByDistance, type Point } from "@/lib/nearby";
import type { Vendor } from "@/types";

/** The customer's saved location, kept in step when they change it anywhere on the page. */
function useCustomerLocation() {
  const [location, setLocation] = useState<PreferredLocation | null>(null);
  useEffect(() => {
    const sync = () => setLocation(readPreferredLocation());
    sync();
    window.addEventListener("lethela:location-changed", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("lethela:location-changed", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  const point: Point | null =
    typeof location?.lat === "number" && typeof location?.lng === "number"
      ? { lat: location.lat, lng: location.lng }
      : null;
  return { location, point };
}

function useRankedShops(vendors: Vendor[], maxKm: number) {
  const { location, point } = useCustomerLocation();
  const lat = point?.lat;
  const lng = point?.lng;
  const ranked = useMemo(
    () =>
      rankShopsByDistance(
        vendors,
        typeof lat === "number" && typeof lng === "number" ? { lat, lng } : null,
        maxKm,
      ),
    [vendors, lat, lng, maxKm],
  );
  return { location, located: Boolean(point), ...ranked };
}

/**
 * Shops for the customer's location: nearest first, each with its distance. Without a saved
 * location every shop shows, as before.
 */
export function NearbyStoreRail({ vendors, maxKm }: { vendors: Vendor[]; maxKm: number }) {
  const { location, located, inReach } = useRankedShops(vendors, maxKm);
  if (inReach.length === 0) return null;
  const title = located && location?.suburb ? `Shops near ${location.suburb}` : "Shops near you";

  return (
    <section id="vendors-near-you" className="container py-6">
      <div className="mb-4 flex items-center justify-between gap-3 sm:gap-4">
        <h2 className="min-w-0 truncate text-xl font-bold leading-tight text-slate-900 sm:text-2xl">
          {title}
        </h2>
        <Link
          href="/search"
          className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-slate-100 px-4 text-sm font-semibold text-slate-900 transition hover:bg-slate-200"
        >
          See all
        </Link>
      </div>
      <div className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto scroll-px-4 px-4 pb-1 sm:gap-5 md:mx-0 md:px-0">
        {inReach.map(({ shop, km }) => (
          <FeedStoreCircle
            key={shop.id}
            v={shop}
            distance={km === null ? undefined : formatDistance(km)}
          />
        ))}
      </div>
    </section>
  );
}

/**
 * Shows the feed only when at least one shop can deliver to the customer's location. Otherwise
 * it says so plainly, instead of listing food nobody can bring them.
 */
export function DeliversHereGate({
  vendors,
  maxKm,
  children,
}: {
  vendors: Vendor[];
  maxKm: number;
  children: ReactNode;
}) {
  const { location, located, inReach } = useRankedShops(vendors, maxKm);
  if (!located || inReach.length > 0) return <>{children}</>;

  const area = location?.suburb || "your area";
  return (
    <section className="container py-8">
      <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-white text-lethela-primary ring-1 ring-slate-200">
          <MapPin className="h-6 w-6" aria-hidden="true" />
        </span>
        <h2 className="mt-4 text-xl font-bold text-slate-900">
          We don&apos;t deliver to {area} yet
        </h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Lethela delivers in Klipfontein View, Midrand for now. Change your location at the top of
          the page, or tell us below that you want Lethela in {area}.
        </p>
        <Link
          href="#bring-lethela"
          className="mt-5 inline-flex min-h-11 items-center rounded-full bg-lethela-primary px-5 text-sm font-semibold text-white hover:bg-lethela-primary/90"
        >
          Bring Lethela to {area}
        </Link>
      </div>
    </section>
  );
}
