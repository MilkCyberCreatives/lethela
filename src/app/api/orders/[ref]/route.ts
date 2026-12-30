import { NextRequest, NextResponse } from "next/server";
import { getDemoOrderDetails, isDemoOrderRef } from "@/lib/demo-order";
import {
  createOrderTrackingToken,
  getOrderRealtimeChannel,
  verifyOrderTrackingToken,
} from "@/lib/order-tracking-access";
import { canRateOrderStatus, getOrderFeedback } from "@/lib/order-feedback";
import {
  ERRAND_STAGES,
  errandTrackingStatus,
  parseErrand,
  pickupStore,
  publicErrand,
} from "@/lib/errands";
import { publicDeliveryDetails, publicOrderItems } from "@/lib/public-order";
import { buildTrackingSnapshot } from "@/lib/order-tracking";
import { runBoundedDbQuery } from "@/lib/query-timeout";
import { checkRateLimit } from "@/lib/rate-limit";
import { auth } from "@/auth";
import { scheduleOrderSweep } from "@/lib/order-automation";

type Params = { params: Promise<{ ref: string }> };

const privateHeaders = {
  "Cache-Control": "private, no-store, max-age=0",
};

export async function GET(req: NextRequest, { params }: Params) {
  const limited = await checkRateLimit({
    key: "order-tracking-details",
    // The page asks every 12 seconds (75 times in 15 minutes) and again when it is opened.
    limit: 240,
    windowMs: 15 * 60 * 1000,
    headers: req.headers,
  });
  if (!limited.ok) {
    return NextResponse.json(
      { ok: false, error: "Too many tracking requests. Please try again later." },
      {
        status: 429,
        headers: { ...privateHeaders, "retry-after": String(limited.retryAfterSec) },
      },
    );
  }

  const { ref } = await params;
  const cleanRef = String(ref || "").trim();
  const normalizedRef = cleanRef.toUpperCase().replace(/\s+/g, "-").replace(/-+/g, "-");
  if (!cleanRef) {
    return NextResponse.json(
      { ok: false, error: "Order reference is required." },
      { status: 400, headers: privateHeaders },
    );
  }

  if (isDemoOrderRef(normalizedRef)) {
    return NextResponse.json(
      { ok: true, order: getDemoOrderDetails() },
      { headers: privateHeaders },
    );
  }

  const order = await runBoundedDbQuery((db) =>
    db.order.findFirst({
      where: {
        OR: [
          { ozowReference: cleanRef },
          { ozowReference: normalizedRef },
          { publicId: cleanRef },
          { publicId: normalizedRef },
        ],
      },
      select: {
        publicId: true,
        ozowReference: true,
        status: true,
        paymentStatus: true,
        userId: true,
        createdAt: true,
        updatedAt: true,
        customerLat: true,
        customerLng: true,
        riderLat: true,
        riderLng: true,
        riderSpeed: true,
        riderLocatedAt: true,
        totalCents: true,
        itemsJson: true,
        vendorId: true,
        assignedRiderId: true,
        vendor: {
          select: {
            name: true,
            slug: true,
            latitude: true,
            longitude: true,
            suburb: true,
            city: true,
          },
        },
      },
    }),
  ).catch(() => null);

  if (!order) {
    return NextResponse.json(
      { ok: false, error: "Order not found." },
      { status: 404, headers: privateHeaders },
    );
  }

  // A customer watching their order keeps the order sweep running while it is open.
  scheduleOrderSweep();

  const trackingToken =
    req.nextUrl.searchParams.get("t")?.trim() || req.headers.get("x-tracking-token")?.trim() || "";
  const session = await auth().catch(() => null);
  const hasDetailedTracking =
    verifyOrderTrackingToken(trackingToken, order.ozowReference || order.publicId) ||
    Boolean(session?.user?.id && session.user.id === order.userId);

  if (!hasDetailedTracking) {
    return NextResponse.json(
      { ok: false, error: "Order not found." },
      { status: 404, headers: privateHeaders },
    );
  }

  const destination =
    order.customerLat != null && order.customerLng != null
      ? { lat: order.customerLat, lng: order.customerLng }
      : null;
  const errand = parseErrand(order.itemsJson);
  const store = pickupStore(order.vendor, order.itemsJson);
  const vendorPoint =
    store.latitude != null && store.longitude != null
      ? { lat: store.latitude, lng: store.longitude }
      : null;
  const riderPoint =
    order.riderLat != null && order.riderLng != null
      ? { lat: order.riderLat, lng: order.riderLng }
      : null;

  const parsedOrderPayload = (() => {
    try {
      return JSON.parse(order.itemsJson || "[]");
    } catch {
      return [];
    }
  })();
  const items = Array.isArray(parsedOrderPayload)
    ? parsedOrderPayload
    : Array.isArray(parsedOrderPayload?.items)
      ? parsedOrderPayload.items
      : [];
  const deliveryDetails =
    !Array.isArray(parsedOrderPayload) && typeof parsedOrderPayload?.deliveryDetails === "object"
      ? parsedOrderPayload.deliveryDetails
      : null;

  const trackingStatus = errand ? errandTrackingStatus(order.status) : order.status;
  const snapshot = buildTrackingSnapshot({
    status: trackingStatus,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    riderLocatedAt: order.riderLocatedAt,
    vendor: vendorPoint,
    destination,
    rider: riderPoint,
  });

  const stage = errand ? ERRAND_STAGES[snapshot.status] : null;
  const tracking = stage
    ? { ...snapshot, statusLabel: stage.label, statusDetail: stage.detail }
    : snapshot;

  const resolvedRef = order.ozowReference || order.publicId;
  const feedback = canRateOrderStatus(order.status)
    ? await getOrderFeedback(order.publicId).catch(() => null)
    : null;
  // A link the customer can send to family so they can follow the delivery too.
  const shareToken = createOrderTrackingToken(resolvedRef, 2 * 24 * 60 * 60);
  const sharePath = `/orders/${encodeURIComponent(resolvedRef)}?t=${encodeURIComponent(shareToken)}`;

  return NextResponse.json(
    {
      ok: true,
      order: {
        id: order.ozowReference || order.publicId,
        publicId: order.publicId,
        status: order.status,
        paymentStatus: order.paymentStatus,
        createdAt: order.createdAt,
        updatedAt: order.updatedAt,
        totalCents: order.totalCents,
        items: publicOrderItems(items),
        deliveryDetails: publicDeliveryDetails(deliveryDetails),
        vendorId: errand ? null : order.vendorId,
        errand: errand ? publicErrand(errand) : null,
        hasRider: Boolean(order.assignedRiderId),
        // Ratings belong to a store on Lethela; a buy-for-me shop is not one.
        canRate: !errand && canRateOrderStatus(order.status) && !feedback,
        feedback: feedback
          ? {
              storeRating: feedback.storeRating,
              riderRating: feedback.riderRating,
              comment: feedback.comment,
            }
          : null,
        sharePath,
        vendor: {
          name: store.name,
          slug: errand ? null : store.slug,
          suburb: store.suburb,
          city: store.city,
          latitude: store.latitude,
          longitude: store.longitude,
        },
        destination,
        rider: riderPoint
          ? {
              lat: riderPoint.lat,
              lng: riderPoint.lng,
              speed: order.riderSpeed,
              locatedAt: order.riderLocatedAt,
              simulated: false,
            }
          : null,
        channel: getOrderRealtimeChannel(resolvedRef),
        tracking,
      },
    },
    { headers: privateHeaders },
  );
}
