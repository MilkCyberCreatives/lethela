import type { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireAdminRequest } from "@/lib/admin-auth";
import { listAdminAuditLogs, logAdminAudit } from "@/lib/admin-audit";
import {
  createDispatchAssignment,
  createRefundCase,
  hasOpenRefundCase,
  listOperationRows,
  recordOrderEvent,
} from "@/lib/order-operations";
import {
  notifyAdminsOfOrder,
  notifyCustomerOfCancellation,
  notifyRiderOfAssignment,
} from "@/lib/order-notifications";
import { dispatchReadyOrder, scheduleOrderSweep } from "@/lib/order-automation";
import { errandStatusProblem } from "@/lib/errand-orders";
import { parseErrand, pickupStore } from "@/lib/errands";
import { closeOpenOffers } from "@/lib/rider-offers";
import { ORDER_CHANGED_MESSAGE, moveOrder } from "@/lib/order-move";
import { markRefundPaid, settleCancellation } from "@/lib/order-refunds";
import { canTransitionOrderStatus } from "@/lib/order-state";
import { isConfirmedPayment } from "@/lib/payment-status";

const ADMIN_OPERATIONAL_STATUSES = [
  "NEW",
  "VENDOR_ACCEPTED",
  "PREPARING",
  "READY_FOR_PICKUP",
  "PICKED_UP",
  "ON_THE_WAY",
  "DELIVERED",
  "CANCELLED",
  "FAILED",
] as const;

const BodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("status"),
    orderRef: z.string().min(3),
    status: z.enum(ADMIN_OPERATIONAL_STATUSES),
    note: z.string().optional(),
  }),
  z.object({
    action: z.literal("refund"),
    orderRef: z.string().min(3),
    amountCents: z.number().int().positive(),
    reason: z.string().min(3),
    evidenceUrl: z.string().optional(),
    note: z.string().optional(),
  }),
  z.object({
    action: z.literal("refund-paid"),
    orderRef: z.string().min(3),
    reference: z.string().trim().min(3).max(120),
  }),
  z.object({
    action: z.literal("dispatch"),
    orderRef: z.string().min(3),
    riderApplicationId: z.string().min(3),
    note: z.string().optional(),
  }),
  z.object({
    action: z.literal("event"),
    orderRef: z.string().min(3),
    type: z.string().min(2),
    note: z.string().optional(),
  }),
]);

async function findOrder(orderRef: string) {
  const clean = orderRef.trim();
  return prisma.order.findFirst({
    where: { OR: [{ publicId: clean }, { ozowReference: clean }] },
    select: {
      id: true,
      publicId: true,
      ozowReference: true,
      status: true,
      assignedRiderId: true,
      paymentStatus: true,
      totalCents: true,
      itemsJson: true,
      createdAt: true,
      vendor: { select: { name: true, phone: true } },
      user: { select: { email: true, name: true } },
    },
  });
}

function parseOrderFinancials(itemsJson: string | null | undefined) {
  try {
    const parsed = JSON.parse(itemsJson || "{}");
    const details = parsed && typeof parsed === "object" ? parsed.deliveryDetails : null;
    const numberValue = (key: string) => {
      const value = details?.[key];
      return typeof value === "number" && Number.isFinite(value)
        ? Math.max(0, Math.round(value))
        : 0;
    };
    return {
      riderTipCents: numberValue("riderTipCents"),
      riderPayoutCents: numberValue("riderPayoutCents"),
      vendorPayoutCents: numberValue("vendorPayoutCents"),
      platformFeeCents: numberValue("platformFeeCents"),
      deliveryDistanceKm:
        typeof details?.deliveryDistanceKm === "number" &&
        Number.isFinite(details.deliveryDistanceKm)
          ? details.deliveryDistanceKm
          : null,
      containsAlcohol: Boolean(details?.containsAlcohol),
    };
  } catch {
    return {
      riderTipCents: 0,
      riderPayoutCents: 0,
      vendorPayoutCents: 0,
      platformFeeCents: 0,
      deliveryDistanceKm: null,
      containsAlcohol: false,
    };
  }
}

function orderPeriodStart(period: string) {
  const now = new Date();
  if (period === "TODAY") {
    now.setHours(0, 0, 0, 0);
    return now;
  }
  if (period === "MONTH") {
    return new Date(now.getFullYear(), now.getMonth(), 1);
  }
  return null;
}

async function loadOrderPage(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  const page = Math.max(1, Number.parseInt(params.get("page") || "1", 10) || 1);
  const pageSize = Math.min(
    100,
    Math.max(1, Number.parseInt(params.get("pageSize") || "40", 10) || 40),
  );
  const status = (params.get("status") || "ALL").trim().toUpperCase();
  const payment = (params.get("payment") || "ALL").trim().toUpperCase();
  const period = (params.get("period") || "ALL").trim().toUpperCase();
  const sort: Prisma.SortOrder = params.get("sort") === "oldest" ? "asc" : "desc";
  const q = (params.get("q") || "").trim();
  const periodStart = orderPeriodStart(period);

  const filters: Prisma.OrderWhereInput[] = [];
  if (status !== "ALL") filters.push({ status });
  if (payment !== "ALL") filters.push({ paymentStatus: payment });
  if (periodStart) filters.push({ createdAt: { gte: periodStart } });
  if (q) {
    filters.push({
      OR: [
        { publicId: { contains: q } },
        { ozowReference: { contains: q } },
        { vendor: { is: { name: { contains: q } } } },
        { user: { is: { name: { contains: q } } } },
        { user: { is: { email: { contains: q } } } },
        { assignedRider: { is: { fullName: { contains: q } } } },
      ],
    });
  }

  const where: Prisma.OrderWhereInput = filters.length ? { AND: filters } : {};
  const [orders, total] = await Promise.all([
    prisma.order.findMany({
      where,
      orderBy: { createdAt: sort },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        publicId: true,
        ozowReference: true,
        status: true,
        paymentStatus: true,
        subtotalCents: true,
        deliveryFeeCents: true,
        riderTipCents: true,
        riderPayoutCents: true,
        vendorPayoutCents: true,
        platformFeeCents: true,
        totalCents: true,
        itemsJson: true,
        createdAt: true,
        vendor: { select: { name: true, phone: true, etaMins: true } },
        user: { select: { email: true, name: true } },
        assignedRider: { select: { fullName: true } },
        _count: { select: { items: true } },
      },
    }),
    prisma.order.count({ where }),
  ]);

  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  return {
    orders: orders.map((order) => {
      const financials = parseOrderFinancials(order.itemsJson);
      const errand = parseErrand(order.itemsJson);
      const store = pickupStore(order.vendor, order.itemsJson);
      return {
        id: order.id,
        publicId: order.publicId,
        ozowReference: order.ozowReference,
        status: order.status,
        paymentStatus: order.paymentStatus,
        subtotalCents: order.subtotalCents,
        deliveryFeeCents: order.deliveryFeeCents,
        riderTipCents: order.riderTipCents || financials.riderTipCents,
        riderPayoutCents:
          order.riderPayoutCents || financials.riderPayoutCents || order.deliveryFeeCents,
        vendorPayoutCents:
          order.vendorPayoutCents ||
          financials.vendorPayoutCents ||
          // The shop in a buy-for-me order is paid at the till, so it is owed nothing.
          (errand ? 0 : order.subtotalCents),
        platformFeeCents: order.platformFeeCents || financials.platformFeeCents,
        deliveryDistanceKm: financials.deliveryDistanceKm,
        containsAlcohol: financials.containsAlcohol,
        etaMins: order.vendor?.etaMins ?? null,
        totalCents: order.totalCents,
        createdAt: order.createdAt,
        vendorName: errand ? `Buy for me: ${store.name}` : store.name || "Unknown vendor",
        vendorPhone: store.phone || null,
        customerName: order.user?.name || null,
        customerEmail: order.user?.email || null,
        riderName: order.assignedRider?.fullName || null,
        itemCount: order._count.items,
      };
    }),
    orderPagination: { page, pageSize, total, pageCount },
  };
}

export async function GET(req: NextRequest) {
  const guard = await requireAdminRequest(req);
  if (!guard.ok)
    return NextResponse.json({ ok: false, error: guard.error }, { status: guard.status });

  scheduleOrderSweep();
  const orderPage = await loadOrderPage(req);
  if (req.nextUrl.searchParams.get("ordersOnly") === "1") {
    return NextResponse.json({ ok: true, ...orderPage });
  }

  const [riders, operations, auditLogs] = await Promise.all([
    prisma.riderApplication.findMany({
      where: { status: "APPROVED" },
      orderBy: { updatedAt: "desc" },
      take: 100,
      select: {
        id: true,
        fullName: true,
        phone: true,
        suburb: true,
        city: true,
        vehicleType: true,
      },
    }),
    listOperationRows(),
    listAdminAuditLogs(),
  ]);

  return NextResponse.json({
    ok: true,
    ...orderPage,
    riders,
    auditLogs,
    ...operations,
  });
}

export async function POST(req: NextRequest) {
  const guard = await requireAdminRequest(req);
  if (!guard.ok)
    return NextResponse.json({ ok: false, error: guard.error }, { status: guard.status });

  const body = await req.json().catch(() => ({}));
  const parsed = BodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Invalid operations payload." }, { status: 400 });
  }

  const requiredPermission =
    parsed.data.action === "refund" || parsed.data.action === "refund-paid"
      ? "refunds:manage"
      : parsed.data.action === "event"
        ? "admin:read"
        : "orders:manage";
  const actionGuard = await requireAdminRequest(req, requiredPermission);
  if (!actionGuard.ok) {
    return NextResponse.json(
      { ok: false, error: actionGuard.error },
      { status: actionGuard.status },
    );
  }

  const order = await findOrder(parsed.data.orderRef);
  if (!order) return NextResponse.json({ ok: false, error: "Order not found." }, { status: 404 });

  const actor = actionGuard.actor;
  if (parsed.data.action === "status") {
    if (parsed.data.status === "CANCELLED" && !parsed.data.note?.trim()) {
      return NextResponse.json(
        { ok: false, error: "A cancellation reason is required." },
        { status: 400 },
      );
    }
    if (!canTransitionOrderStatus(order.status, parsed.data.status)) {
      return NextResponse.json(
        { ok: false, error: `Order cannot move from ${order.status} to ${parsed.data.status}.` },
        { status: 409 },
      );
    }
    const errandProblem = errandStatusProblem(order.itemsJson, parsed.data.status);
    if (errandProblem) {
      return NextResponse.json({ ok: false, error: errandProblem }, { status: 409 });
    }
    const { status } = parsed.data;
    const moved = await moveOrder(order, {
      status,
      statusReason: parsed.data.note?.trim() || null,
      // Riders can only take an order that nobody has, so putting it back frees it first.
      ...(status === "READY_FOR_PICKUP" ? { assignedRiderId: null } : {}),
      // Riders are not followed once an order is over.
      ...(["READY_FOR_PICKUP", "DELIVERED", "CANCELLED"].includes(status)
        ? { riderLat: null, riderLng: null, riderSpeed: null }
        : {}),
    });
    if (!moved) {
      return NextResponse.json({ ok: false, error: ORDER_CHANGED_MESSAGE }, { status: 409 });
    }
    await recordOrderEvent({
      orderId: order.id,
      publicId: order.publicId,
      type: `STATUS_${parsed.data.status}`,
      actor,
      note: parsed.data.note,
      meta: { previousStatus: order.status },
    });
    await logAdminAudit({
      actor,
      action: `set_order_${parsed.data.status.toLowerCase()}`,
      targetType: "order",
      targetId: order.id,
      before: { status: order.status },
      after: { status: parsed.data.status, publicId: order.publicId },
    });
    if (parsed.data.status === "READY_FOR_PICKUP") {
      await dispatchReadyOrder(order.id);
    }
    if (parsed.data.status === "CANCELLED") {
      await notifyCustomerOfCancellation(order.id).catch(() => null);
      await settleCancellation(order, "admin");
    }
  }

  if (parsed.data.action === "refund") {
    if (!isConfirmedPayment(order.paymentStatus) || parsed.data.amountCents > order.totalCents) {
      return NextResponse.json(
        { ok: false, error: "Refund amount or payment state is invalid." },
        { status: 409 },
      );
    }
    if (await hasOpenRefundCase(order.id)) {
      return NextResponse.json(
        { ok: false, error: "An open refund case already exists for this order." },
        { status: 409 },
      );
    }
    // A full refund closes the order; a part refund leaves it running.
    const everything = parsed.data.amountCents >= order.totalCents;
    if (everything && !canTransitionOrderStatus(order.status, "REFUND_REQUESTED")) {
      return NextResponse.json(
        { ok: false, error: "A rider has this order. Cancel it or wait until it is delivered." },
        { status: 409 },
      );
    }
    if (
      everything &&
      !(await moveOrder(order, { status: "REFUND_REQUESTED", statusReason: parsed.data.reason }))
    ) {
      return NextResponse.json({ ok: false, error: ORDER_CHANGED_MESSAGE }, { status: 409 });
    }
    await createRefundCase({
      orderId: order.id,
      publicId: order.publicId,
      amountCents: parsed.data.amountCents,
      reason: parsed.data.reason,
      evidenceUrl: parsed.data.evidenceUrl,
      note: parsed.data.note,
      actor,
    });
    await recordOrderEvent({
      orderId: order.id,
      publicId: order.publicId,
      type: "REFUND_REQUESTED",
      actor,
      note: parsed.data.reason,
      meta: { amountCents: parsed.data.amountCents },
    });
    await logAdminAudit({
      actor,
      action: "create_refund_case",
      targetType: "order",
      targetId: order.id,
      after: {
        publicId: order.publicId,
        amountCents: parsed.data.amountCents,
        reason: parsed.data.reason,
      },
    });
  }

  if (parsed.data.action === "refund-paid") {
    const { reference } = parsed.data;
    const paid = await markRefundPaid(order, { reference, actor });
    if (!paid.ok) {
      return NextResponse.json({ ok: false, error: paid.error }, { status: paid.status });
    }
    await logAdminAudit({
      actor,
      action: "refund_paid",
      targetType: "order",
      targetId: order.id,
      after: { publicId: order.publicId, reference },
    });
  }

  if (parsed.data.action === "dispatch") {
    if (
      !isConfirmedPayment(order.paymentStatus) ||
      !["READY_FOR_PICKUP", "RIDER_ASSIGNED"].includes(order.status)
    ) {
      return NextResponse.json(
        { ok: false, error: "Only a paid order ready for pickup can be assigned." },
        { status: 409 },
      );
    }
    const errandProblem = errandStatusProblem(order.itemsJson, "READY_FOR_PICKUP");
    if (errandProblem) {
      return NextResponse.json({ ok: false, error: errandProblem }, { status: 409 });
    }
    const rider = await prisma.riderApplication.findUnique({
      where: { id: parsed.data.riderApplicationId },
      select: { id: true, fullName: true, phone: true, status: true },
    });
    if (!rider || rider.status !== "APPROVED") {
      return NextResponse.json({ ok: false, error: "Choose an approved rider." }, { status: 400 });
    }
    if (order.status === "RIDER_ASSIGNED" && order.assignedRiderId === rider.id) {
      return NextResponse.json(
        { ok: false, error: "This rider is already assigned to the order." },
        { status: 409 },
      );
    }
    if (!(await moveOrder(order, { status: "RIDER_ASSIGNED", assignedRiderId: rider.id }))) {
      return NextResponse.json({ ok: false, error: ORDER_CHANGED_MESSAGE }, { status: 409 });
    }
    await createDispatchAssignment({
      orderId: order.id,
      publicId: order.publicId,
      riderApplicationId: rider.id,
      riderName: rider.fullName,
      riderPhone: rider.phone,
      note: parsed.data.note,
      actor,
    });
    await recordOrderEvent({
      orderId: order.id,
      publicId: order.publicId,
      type: "RIDER_ASSIGNED",
      actor,
      note: parsed.data.note,
      meta: { riderId: rider.id, riderName: rider.fullName },
    });
    await logAdminAudit({
      actor,
      action: "assign_rider",
      targetType: "order",
      targetId: order.id,
      before: { status: order.status },
      after: { status: "RIDER_ASSIGNED", riderId: rider.id, riderName: rider.fullName },
    });
    // Riders who were alerted about the order see it has been taken.
    await closeOpenOffers(order.id, rider.id).catch(() => null);
    // The assignment is saved even if a message cannot go out.
    await notifyRiderOfAssignment(order.id, rider.id).catch(() => null);
    if (parseErrand(order.itemsJson)) {
      await notifyAdminsOfOrder(order.id, "errand-money").catch(() => null);
    }
  }

  if (parsed.data.action === "event") {
    await recordOrderEvent({
      orderId: order.id,
      publicId: order.publicId,
      type: parsed.data.type,
      actor,
      note: parsed.data.note,
    });
    await logAdminAudit({
      actor,
      action: "record_order_note",
      targetType: "order",
      targetId: order.id,
      after: { publicId: order.publicId, type: parsed.data.type },
    });
  }

  return NextResponse.json({ ok: true });
}
