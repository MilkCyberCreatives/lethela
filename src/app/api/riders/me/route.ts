import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { createRiderConsoleToken } from "@/lib/rider-console";
import { prisma } from "@/server/db";
import { getRiderReadiness } from "@/lib/rider-readiness";
import { joinAddress, parseOrderPayload, riderDropoff } from "@/lib/order-notifications";
import {
  parseErrand,
  pickupStore,
  riderHasShoppingMoney,
  riderHoldsCents,
  shoppingList,
  ERRAND_MONEY_METHODS,
  ERRAND_SUBSTITUTIONS,
} from "@/lib/errands";
import { CONFIRMED_PAYMENT_STATUSES, isCashOnDelivery } from "@/lib/payment-status";

const ACTIVE_ORDER_STATUSES = [
  "NEW",
  "VENDOR_ACCEPTED",
  "PREPARING",
  "READY_FOR_PICKUP",
  "RIDER_ASSIGNED",
  "PICKED_UP",
  "ON_THE_WAY",
];

function safeConsoleUrl(ref: string, riderId: string) {
  try {
    const token = createRiderConsoleToken(ref, 12, riderId);
    return `/rider/${encodeURIComponent(ref)}?token=${encodeURIComponent(token)}`;
  } catch {
    return null;
  }
}

function readRiderTip(itemsJson: string | null | undefined) {
  try {
    const parsed = JSON.parse(itemsJson || "{}");
    const value = parsed?.deliveryDetails?.riderTipCents;
    return typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
  } catch {
    return 0;
  }
}

export async function GET() {
  const session = await auth().catch(() => null);
  if (!session?.user?.id) {
    return NextResponse.json({ ok: false, error: "Sign in required." }, { status: 401 });
  }

  if (session.user.role !== "RIDER" && session.user.role !== "ADMIN") {
    return NextResponse.json({ ok: false, error: "Rider access required." }, { status: 403 });
  }

  const sessionEmail = session.user.email?.trim().toLowerCase() || null;
  const riderIdentityFilters = [
    { userId: session.user.id },
    ...(sessionEmail ? [{ userId: null, email: sessionEmail }] : []),
  ];

  const [user, application] = await Promise.all([
    prisma.user.findUnique({
      where: { id: session.user.id },
      select: { id: true, name: true, email: true, role: true, image: true, createdAt: true },
    }),
    prisma.riderApplication.findFirst({
      where: { OR: riderIdentityFilters },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        licenseCode: true,
        suburb: true,
        city: true,
        vehicleType: true,
        vehicleRegistration: true,
        availableHours: true,
        emergencyContactName: true,
        emergencyContactPhone: true,
        hasSmartphone: true,
        hasBankAccount: true,
        experience: true,
        aiSummary: true,
        status: true,
        reviewReason: true,
        createdAt: true,
        updatedAt: true,
      },
    }),
  ]);

  if (!user) {
    return NextResponse.json({ ok: false, error: "User not found." }, { status: 404 });
  }

  const approved = application?.status === "APPROVED";
  const activeOrders = approved
    ? await prisma.order.findMany({
        where: {
          assignedRiderId: application?.id || "__none__",
          status: { in: ACTIVE_ORDER_STATUSES },
          paymentStatus: { in: CONFIRMED_PAYMENT_STATUSES },
        },
        orderBy: { updatedAt: "desc" },
        take: 12,
        select: {
          publicId: true,
          ozowReference: true,
          status: true,
          totalCents: true,
          paymentStatus: true,
          deliveryFeeCents: true,
          riderTipCents: true,
          riderPayoutCents: true,
          itemsJson: true,
          riderLocatedAt: true,
          createdAt: true,
          updatedAt: true,
          vendor: {
            select: {
              name: true,
              phone: true,
              address: true,
              suburb: true,
              city: true,
              latitude: true,
              longitude: true,
              pickupInstructions: true,
            },
          },
        },
      })
    : [];

  return NextResponse.json({
    ok: true,
    user,
    application,
    readiness: {
      approved,
      canReceiveDispatch:
        approved &&
        Boolean(process.env.RIDER_CONSOLE_SECRET?.trim() || process.env.NEXTAUTH_SECRET?.trim()),
      hasApplication: Boolean(application),
      documentsReady: Boolean(
        application?.hasSmartphone && application?.hasBankAccount && application?.licenseCode,
      ),
      area: application ? [application.suburb, application.city].filter(Boolean).join(", ") : null,
      profile: application ? getRiderReadiness(application) : null,
    },
    activeOrders: activeOrders.map((order) => {
      const ref = order.ozowReference || order.publicId;
      const riderTipCents = order.riderTipCents || readRiderTip(order.itemsJson);
      const errand = parseErrand(order.itemsJson);
      const store = pickupStore(order.vendor, order.itemsJson);
      return {
        ref,
        status: order.status,
        vendor: store.name || "Unknown vendor",
        pickupArea: joinAddress(store.address, store.suburb, store.city) || "Area not set",
        pickupInstructions: store.pickupInstructions || null,
        vendorPhone: store.phone || null,
        errand: errand
          ? {
              lines: shoppingList(parseOrderPayload(order.itemsJson).items),
              budgetCents: errand.budgetCents,
              substitution: ERRAND_SUBSTITUTIONS[errand.substitution],
              money:
                errand.money && riderHasShoppingMoney(errand, application?.id)
                  ? {
                      method: ERRAND_MONEY_METHODS[errand.money.method],
                      reference: errand.money.reference,
                    }
                  : null,
              spentCents: errand.purchase?.spentCents ?? null,
              giveBackCents: riderHoldsCents(errand),
            }
          : null,
        // Only the rider assigned to an active order gets the customer's details.
        dropoff: riderDropoff(order.itemsJson),
        totalCents: order.totalCents,
        collectCashCents: isCashOnDelivery(order.paymentStatus) ? order.totalCents : 0,
        deliveryFeeCents: order.deliveryFeeCents,
        riderTipCents,
        riderPayoutCents: order.riderPayoutCents || order.deliveryFeeCents + riderTipCents,
        riderLocatedAt: order.riderLocatedAt,
        createdAt: order.createdAt,
        updatedAt: order.updatedAt,
        consoleUrl: application ? safeConsoleUrl(ref, application.id) : null,
      };
    }),
  });
}
