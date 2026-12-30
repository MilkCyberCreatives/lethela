"use client";

import { formatSaDateTime } from "@/lib/sa-date";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import Footer from "@/components/Footer";
import MainHeader from "@/components/MainHeader";
import OrderMap from "@/components/OrderMap";
import { OrderActions, OrderRatingCard } from "@/components/OrderAfterCare";
import { formatZAR } from "@/lib/format";
import { ERRAND_STAGES, type PublicErrand } from "@/lib/errands";
import { getPusherClient } from "@/lib/pusher-client";
import { pushDataLayerEvent } from "@/lib/visitor";
import {
  getTrackingStatusDetail,
  getTrackingStatusLabel,
  isTerminalTrackingStatus,
  normalizeTrackingStatus,
  type TrackingOrderStatus,
} from "@/lib/order-tracking";

type OrderItem = {
  itemId?: string;
  name?: string;
  qty?: number;
  priceCents?: number;
  isAlcohol?: boolean;
};

type TrackingPayload = {
  status: TrackingOrderStatus;
  statusLabel: string;
  statusDetail: string;
  etaLabel: string;
  progressPct: number;
  rider?: { lat: number; lng: number } | null;
  hasLiveRider: boolean;
};

type OrderPayload = {
  id: string;
  publicId?: string;
  status: string;
  paymentStatus: string;
  createdAt: string;
  updatedAt?: string;
  totalCents: number | null;
  items?: OrderItem[];
  vendorId?: string | null;
  errand?: PublicErrand | null;
  hasRider?: boolean;
  canRate?: boolean;
  feedback?: { storeRating: number; riderRating: number | null; comment: string } | null;
  sharePath?: string | null;
  vendor?: {
    name?: string;
    slug?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    suburb?: string | null;
    city?: string | null;
  } | null;
  destination?: { lat: number; lng: number } | null;
  rider?: {
    lat: number;
    lng: number;
    speed?: number | null;
    locatedAt?: string | null;
    simulated?: boolean;
  } | null;
  channel?: string | null;
  tracking?: TrackingPayload | null;
};

const STAGES: TrackingOrderStatus[] = [
  "PENDING",
  "ACCEPTED",
  "PREPARING",
  "PICKED_UP",
  "ON_THE_WAY",
  "DELIVERED",
];

function normalizeRef(value: string) {
  return String(value || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

function formatDateTime(value?: string | null) {
  if (!value) return "Just now";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Just now";
  return formatSaDateTime(date);
}

function formatLocation(vendor?: OrderPayload["vendor"]) {
  return [vendor?.suburb, vendor?.city].filter(Boolean).join(", ") || "Location updating";
}

function buildFallbackTracking(order: OrderPayload): TrackingPayload {
  const status = normalizeTrackingStatus(order.status);
  return {
    status,
    statusLabel: getTrackingStatusLabel(status),
    statusDetail: getTrackingStatusDetail(status),
    etaLabel:
      status === "PENDING"
        ? "35-45 min"
        : status === "ACCEPTED"
          ? "30-40 min"
          : status === "PREPARING"
            ? "20-30 min"
            : status === "PICKED_UP"
              ? "12-20 min"
              : status === "ON_THE_WAY" || status === "OUT_FOR_DELIVERY"
                ? "8-15 min"
                : status === "DELIVERED"
                  ? "Delivered"
                  : "Cancelled",
    progressPct:
      status === "PENDING"
        ? 12
        : status === "ACCEPTED"
          ? 26
          : status === "PREPARING"
            ? 42
            : status === "PICKED_UP"
              ? 64
              : status === "ON_THE_WAY" || status === "OUT_FOR_DELIVERY"
                ? 78
                : 100,
    rider: order.rider ? { lat: order.rider.lat, lng: order.rider.lng } : null,
    hasLiveRider: Boolean(order.rider && !order.rider.simulated),
  };
}

export default function OrderTrackingPage() {
  const params = useParams<{ ref?: string | string[] }>();
  const searchParams = useSearchParams();
  const [ref] = useState(() => {
    const value = Array.isArray(params?.ref) ? params.ref[0] : params?.ref;
    return normalizeRef(value || "");
  });
  const [order, setOrder] = useState<OrderPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastEventAt, setLastEventAt] = useState<string | null>(null);

  const load = useCallback(
    async (silent = false) => {
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const token = searchParams?.get("t")?.trim() || "";
        const trackingParam = token ? `?t=${encodeURIComponent(token)}` : "";
        const response = await fetch(`/api/orders/${encodeURIComponent(ref)}${trackingParam}`, {
          cache: "no-store",
        });
        const json = await response.json().catch(() => ({}));

        if (!response.ok || !json?.ok || !json.order) {
          // A hiccup while the order is on screen: keep showing it and ask again shortly.
          if (silent && response.status !== 404) return;
          setOrder(null);
          setError(
            response.status === 404
              ? "Order not found. Please check your reference and try again."
              : "Could not load order tracking right now.",
          );
          return;
        }

        setOrder(json.order as OrderPayload);
      } catch {
        if (silent) return;
        setOrder(null);
        setError("Could not load order tracking right now.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [ref, searchParams],
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  useEffect(() => {
    pushDataLayerEvent("track_order_view");
  }, []);

  useEffect(() => {
    if (!order || isTerminalTrackingStatus(order.status) || document.visibilityState !== "visible")
      return;
    const timer = window.setInterval(() => {
      void load(true);
    }, 12000);
    return () => window.clearInterval(timer);
  }, [load, order]);

  useEffect(() => {
    if (!order || isTerminalTrackingStatus(order.status)) return;

    const refreshIfVisible = () => {
      if (document.visibilityState === "visible") {
        void load(true);
      }
    };

    window.addEventListener("focus", refreshIfVisible);
    window.addEventListener("online", refreshIfVisible);
    document.addEventListener("visibilitychange", refreshIfVisible);
    return () => {
      window.removeEventListener("focus", refreshIfVisible);
      window.removeEventListener("online", refreshIfVisible);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [load, order]);

  useEffect(() => {
    if (loading || error) return;

    const pusher = getPusherClient();
    if (!pusher) return;

    const channelName = order?.channel;
    if (!channelName) return;
    const channel = pusher.subscribe(channelName);

    const onEvent = () => {
      setLastEventAt(new Date().toISOString());
      void load(true);
    };

    channel.bind("status", onEvent);
    channel.bind("location", onEvent);

    return () => {
      channel.unbind("status", onEvent);
      channel.unbind("location", onEvent);
      pusher.unsubscribe(channelName);
    };
  }, [error, load, loading, order]);

  const tracking = useMemo(
    () => (order ? order.tracking || buildFallbackTracking(order) : null),
    [order],
  );
  const stageIndex = tracking ? STAGES.indexOf(tracking.status) : -1;
  const vendorPoint =
    order?.vendor?.latitude != null && order?.vendor?.longitude != null
      ? { lat: Number(order.vendor.latitude), lng: Number(order.vendor.longitude) }
      : null;
  const destinationPoint = order?.destination
    ? { lat: Number(order.destination.lat), lng: Number(order.destination.lng) }
    : null;
  const riderPoint = tracking?.rider || null;
  const items = order?.items ?? [];
  const errand = order?.errand ?? null;
  const trackingToken = searchParams?.get("t")?.trim() || "";

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <MainHeader />
      <main className="container py-10 md:py-14">
        <h1 className="text-2xl font-bold">Order tracking</h1>
        <p className="mt-1 text-slate-600">
          Reference: <span className="font-mono">{ref}</span>
        </p>

        {loading ? (
          <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
            Loading live tracking...
          </div>
        ) : null}

        {error ? (
          <div className="mt-6 rounded-xl border border-red-300/30 bg-red-300/10 p-4">
            <p className="text-sm text-red-700">{error}</p>
            <div className="mt-3 flex flex-wrap gap-4 text-sm">
              <Link href="/track" className="underline">
                Try another reference
              </Link>
              <Link href="/" className="underline">
                Back to home
              </Link>
            </div>
          </div>
        ) : null}

        {!loading && !error && order && tracking ? (
          <>
            <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="grid gap-2 text-sm text-slate-600 sm:grid-cols-3">
                <div>
                  Current stage:{" "}
                  <span className="font-semibold text-slate-900">{tracking.statusLabel}</span>
                </div>
                {errand ? (
                  <div>
                    Shop: <span className="font-semibold text-slate-900">{errand.shopName}</span>
                  </div>
                ) : (
                  <div>
                    ETA: <span className="font-semibold text-slate-900">{tracking.etaLabel}</span>
                  </div>
                )}
                {order.totalCents != null ? (
                  <div>
                    Total:{" "}
                    <span className="font-semibold text-slate-900">
                      {formatZAR(order.totalCents)}
                    </span>
                  </div>
                ) : null}
              </div>
            </div>

            <OrderActions
              reference={ref}
              sharePath={order.sharePath}
              isFinished={isTerminalTrackingStatus(order.status)}
              vendorId={order.vendorId}
              vendorSlug={order.vendor?.slug}
              vendorName={order.vendor?.name}
              items={items}
            />

            <div className="mt-8 grid gap-6 lg:grid-cols-[0.85fr,1.15fr]">
              <div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="font-semibold">Order journey</div>
                    {normalizeTrackingStatus(order.status) === "CANCELLED" ? (
                      <StatusBadge>Cancelled</StatusBadge>
                    ) : null}
                  </div>
                  <p className="mt-3 text-sm text-slate-600">{tracking.statusDetail}</p>
                  <div className="mt-4 h-2 rounded-full bg-slate-100">
                    <div
                      className="h-2 rounded-full bg-lethela-primary"
                      style={{ width: `${tracking.progressPct}%` }}
                    />
                  </div>
                  <ol className="mt-5 relative border-l border-slate-200 pl-6">
                    {STAGES.map((stage, index) => {
                      const reached = stageIndex >= index;
                      const current = tracking.status === stage;
                      return (
                        <li key={stage} className="relative mb-6">
                          <span
                            className={`absolute -left-[33px] top-[2px] h-4 w-4 rounded-full ${
                              reached ? "bg-lethela-primary" : "bg-slate-100"
                            }`}
                          />
                          <div className={`font-medium ${reached ? "" : "text-slate-500"}`}>
                            {errand ? ERRAND_STAGES[stage].label : stage.replaceAll("_", " ")}
                          </div>
                          <p className="mt-1 text-xs text-slate-500">
                            {current
                              ? tracking.statusDetail
                              : errand
                                ? ERRAND_STAGES[stage].detail
                                : getTrackingStatusDetail(stage)}
                          </p>
                        </li>
                      );
                    })}
                  </ol>
                </div>

                <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="font-semibold">Order summary</div>
                  <div className="mt-3 space-y-3">
                    {items.length > 0 ? (
                      items.map((item, index) => (
                        <div
                          key={`${item.itemId || item.name || "item"}-${index}`}
                          className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-3"
                        >
                          <div>
                            <p className="text-sm font-medium text-slate-900">
                              {item.name || "Item"}
                            </p>
                            <p className="mt-1 text-xs text-slate-500">Qty {item.qty || 1}</p>
                          </div>
                          {errand ? null : (
                            <p className="text-sm font-semibold text-slate-900">
                              {formatZAR((item.priceCents || 0) * (item.qty || 1))}
                            </p>
                          )}
                        </div>
                      ))
                    ) : (
                      <div className="rounded-lg border border-slate-200 px-3 py-3 text-sm text-slate-600">
                        Item details will appear once the order payload is available.
                      </div>
                    )}
                  </div>
                  {errand ? (
                    <ErrandSummary errand={errand} reference={ref} trackingToken={trackingToken} />
                  ) : null}
                </div>
              </div>

              <div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="font-semibold">Live map</div>
                    <div className="text-sm text-slate-700">
                      {tracking.hasLiveRider ? "Live rider signal" : "Smart route estimate"}
                    </div>
                  </div>
                  <div className="mt-3">
                    <OrderMap rider={riderPoint} vendor={vendorPoint} dest={destinationPoint} />
                  </div>
                  <div className="mt-3 space-y-1 text-xs text-slate-500">
                    <p>
                      {errand ? "Shop" : "Vendor"}: {order.vendor?.name || "Unknown"} | Area:{" "}
                      {formatLocation(order.vendor)}
                    </p>
                    <p>
                      {refreshing
                        ? "Refreshing..."
                        : `Last updated ${formatDateTime(lastEventAt || order.updatedAt || order.createdAt)}`}
                    </p>
                  </div>
                </div>

                <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="grid gap-2 text-sm text-slate-600 sm:grid-cols-2">
                    <div>
                      Payment:{" "}
                      <span className="font-semibold text-slate-900">
                        {order.paymentStatus === "CASH"
                          ? `Cash on delivery${order.totalCents != null ? `: pay ${formatZAR(order.totalCents)} to the rider` : ""}`
                          : order.paymentStatus}
                      </span>
                    </div>
                    <div>
                      Rider signal:{" "}
                      <span className="font-semibold text-slate-900">
                        {tracking.hasLiveRider
                          ? "Live"
                          : tracking.status === "OUT_FOR_DELIVERY" ||
                              tracking.status === "ON_THE_WAY"
                            ? "Estimated"
                            : "Pending"}
                      </span>
                    </div>
                    <div>
                      Placed:{" "}
                      <span className="font-semibold text-slate-900">
                        {formatDateTime(order.createdAt)}
                      </span>
                    </div>
                    <div>
                      Reference: <span className="font-semibold text-slate-900">{ref}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <OrderRatingCard
              reference={ref}
              trackingToken={trackingToken}
              vendorName={order.vendor?.name}
              hasRider={Boolean(order.hasRider)}
              canRate={Boolean(order.canRate)}
              feedback={order.feedback ?? null}
            />

            <div className="mt-6">
              <Link href="/track" className="underline">
                Track another order
              </Link>
            </div>
          </>
        ) : null}
      </main>
      <Footer />
    </div>
  );
}

/** Buy for me: what was allowed, what the slip came to and what goes back to the customer. */
function ErrandSummary({
  errand,
  reference,
  trackingToken,
}: {
  errand: PublicErrand;
  reference: string;
  trackingToken: string;
}) {
  const rows = [
    { label: "The most we may spend", value: formatZAR(errand.budgetCents) },
    ...(errand.spentCents != null
      ? [{ label: "Spent at the shop", value: formatZAR(errand.spentCents) }]
      : []),
    { label: "Service fee", value: formatZAR(errand.serviceFeeCents) },
    ...(errand.refundCents
      ? [
          {
            label: errand.refundPaid ? "Paid back to you" : "Coming back to you",
            value: formatZAR(errand.refundCents),
          },
        ]
      : []),
  ];
  const slipParam = trackingToken ? `?t=${encodeURIComponent(trackingToken)}` : "";
  return (
    <div className="mt-4 border-t border-slate-200 pt-3 text-sm">
      <dl className="space-y-2">
        {rows.map((row) => (
          <div key={row.label} className="flex items-center justify-between gap-3">
            <dt className="text-slate-600">{row.label}</dt>
            <dd className="font-semibold text-slate-900">{row.value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-slate-600">If something is sold out: {errand.substitution}</p>
      {errand.note ? <p className="mt-2 text-slate-600">Your rider says: {errand.note}</p> : null}
      {errand.hasSlip ? (
        <a
          href={`/api/orders/${encodeURIComponent(reference)}/slip${slipParam}`}
          target="_blank"
          rel="noreferrer"
          className="mt-2 inline-flex min-h-11 items-center font-semibold text-lethela-primary underline underline-offset-4"
        >
          See the till slip
        </a>
      ) : null}
    </div>
  );
}

function StatusBadge({ children }: { children: ReactNode }) {
  return (
    <span className="rounded-full border border-slate-200 px-3 py-1 text-xs text-slate-600">
      {children}
    </span>
  );
}
