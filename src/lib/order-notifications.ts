import { prisma, prismaRuntimeInfo } from "@/server/db";
import {
  escapeHtml,
  hasWhatsAppChannel,
  normalizeWhatsAppRecipient,
  sendEmail,
  sendTwilioWhatsApp,
  settleWithin,
  splitCsv,
} from "@/lib/notification-channels";
import { sendPushToAdmins, sendPushToUsers } from "@/lib/push-notifications";
import { createNotification, createNotificationForUsers, notifyStaff } from "@/lib/notifications";
import { absoluteUrl } from "@/lib/site";
import { isCashOnDelivery, isOnlinePaid } from "@/lib/payment-status";
import { isGuestEmail } from "@/lib/guest-customers";
import { ERRAND_STAGES, errandTrackingStatus, parseErrand, pickupStore } from "@/lib/errands";

type OrderPayloadItem = {
  name?: string;
  qty?: number;
  priceCents?: number;
  isAlcohol?: boolean;
};

type DeliveryDetails = {
  customerName?: string;
  customerPhone?: string;
  whatsappNumber?: string;
  standNumber?: string;
  streetSection?: string;
  destinationSuburb?: string;
  landmark?: string;
  deliveryNotes?: string;
  containsAlcohol?: boolean;
};

type ParsedOrderPayload = {
  items: OrderPayloadItem[];
  deliveryDetails: DeliveryDetails | null;
};

function rand(cents: number | null | undefined) {
  return `R${((cents || 0) / 100).toFixed(2)}`;
}

function cleanLine(value: unknown) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseOrderPayload(itemsJson: string | null | undefined): ParsedOrderPayload {
  try {
    const parsed = JSON.parse(itemsJson || "[]");
    if (Array.isArray(parsed)) return { items: parsed, deliveryDetails: null };
    return {
      items: Array.isArray(parsed?.items) ? parsed.items : [],
      deliveryDetails:
        parsed?.deliveryDetails && typeof parsed.deliveryDetails === "object"
          ? parsed.deliveryDetails
          : null,
    };
  } catch {
    return { items: [], deliveryDetails: null };
  }
}

export function buildVendorOrderWhatsAppMessage(input: {
  orderRef: string;
  vendorName: string;
  totalCents: number;
  deliveryFeeCents: number;
  vendorPayoutCents?: number;
  items: OrderPayloadItem[];
  deliveryDetails: DeliveryDetails | null;
  dashboardUrl: string;
  cashOnDelivery?: boolean;
}) {
  const details = input.deliveryDetails;
  const customerName = cleanLine(details?.customerName) || "Not supplied";
  const customerPhone =
    cleanLine(details?.customerPhone) || cleanLine(details?.whatsappNumber) || "Not supplied";
  const address = [
    cleanLine(details?.standNumber),
    cleanLine(details?.streetSection),
    cleanLine(details?.destinationSuburb),
  ]
    .filter(Boolean)
    .join(", ");
  const itemLines = input.items.slice(0, 8).map((item) => {
    const qty = Number.isFinite(item.qty) && Number(item.qty) > 0 ? Number(item.qty) : 1;
    return `- ${qty} x ${cleanLine(item.name) || "Item"}`;
  });
  const extraItems =
    input.items.length > itemLines.length ? input.items.length - itemLines.length : 0;
  const containsAlcohol =
    Boolean(details?.containsAlcohol) || input.items.some((item) => Boolean(item.isAlcohol));

  return [
    input.cashOnDelivery
      ? `New Lethela order for ${input.vendorName} (cash on delivery)`
      : `New paid Lethela order for ${input.vendorName}`,
    `Order: ${input.orderRef}`,
    `Customer: ${customerName}`,
    `Phone: ${customerPhone}`,
    `Address: ${address || "Not supplied"}`,
    details?.landmark ? `Landmark: ${cleanLine(details.landmark)}` : "",
    details?.deliveryNotes ? `Notes: ${cleanLine(details.deliveryNotes)}` : "",
    "Items:",
    ...(itemLines.length ? itemLines : ["- Items are available in the dashboard"]),
    extraItems ? `- plus ${extraItems} more item(s)` : "",
    input.vendorPayoutCents ? `Your payout: ${rand(input.vendorPayoutCents)}` : "",
    `Delivery fee: ${rand(input.deliveryFeeCents)}`,
    input.cashOnDelivery
      ? `Total: ${rand(input.totalCents)}, paid in cash to the rider. Lethela pays you as usual.`
      : `Total paid: ${rand(input.totalCents)}`,
    containsAlcohol ? "Liquor order — ID check required." : "",
    `Dashboard: ${input.dashboardUrl}`,
  ]
    .filter(Boolean)
    .join("\n");
}

/** Joins address parts, leaving out a part that an earlier one already contains. */
export function joinAddress(...parts: unknown[]) {
  const kept: string[] = [];
  for (const part of parts.map(cleanLine).filter(Boolean)) {
    const lower = part.toLowerCase();
    if (!kept.some((existing) => existing.toLowerCase().includes(lower))) kept.push(part);
  }
  return kept.join(", ");
}

/** What the assigned rider needs to find the customer. */
export function riderDropoff(itemsJson: string | null | undefined) {
  const { items, deliveryDetails: details } = parseOrderPayload(itemsJson);
  return {
    customerName: cleanLine(details?.customerName),
    phone: cleanLine(details?.customerPhone) || cleanLine(details?.whatsappNumber),
    address: joinAddress(details?.standNumber, details?.streetSection, details?.destinationSuburb),
    landmark: cleanLine(details?.landmark),
    notes: cleanLine(details?.deliveryNotes),
    containsAlcohol:
      Boolean(details?.containsAlcohol) || items.some((item) => Boolean(item?.isAlcohol)),
  };
}

// The customer's name and phone number stay in the rider dashboard, not in the message.
function cashLine(collectCashCents: number | undefined) {
  return collectCashCents
    ? `Cash on delivery: collect ${rand(collectCashCents)} from the customer.`
    : "";
}

const ERRAND_RIDER_LINE =
  "Buy for me: Lethela sends you the shopping money first. Never use your own money, and keep the till slip.";

export function buildRiderAssignmentMessage(input: {
  orderRef: string;
  vendorName: string;
  pickupAddress: string;
  dropoff: ReturnType<typeof riderDropoff>;
  earnCents: number;
  dashboardUrl: string;
  collectCashCents?: number;
  isErrand?: boolean;
}) {
  return [
    `New Lethela delivery for you: ${input.orderRef}`,
    `${input.isErrand ? "Buy at" : "Collect from"}: ${joinAddress(input.vendorName, input.pickupAddress) || "See your dashboard"}`,
    `Deliver to: ${input.dropoff.address || "See your dashboard"}`,
    input.dropoff.landmark ? `Landmark: ${input.dropoff.landmark}` : "",
    input.dropoff.containsAlcohol ? "Liquor order: check the customer's ID at handover." : "",
    cashLine(input.collectCashCents),
    input.isErrand ? ERRAND_RIDER_LINE : "",
    `You earn: ${rand(input.earnCents)}`,
    `Customer details and delivery buttons: ${input.dashboardUrl}`,
  ]
    .filter(Boolean)
    .join("\n");
}

async function ensureOrderNotificationLog() {
  if (prismaRuntimeInfo.provider === "postgresql") {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS app_order_notification_logs (
        id TEXT PRIMARY KEY,
        order_id TEXT NOT NULL,
        event TEXT NOT NULL,
        channel TEXT NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
  } else {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS app_order_notification_logs (
        id TEXT PRIMARY KEY,
        order_id TEXT NOT NULL,
        event TEXT NOT NULL,
        channel TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
  }

  await prisma.$executeRawUnsafe(`
    CREATE UNIQUE INDEX IF NOT EXISTS app_order_notification_logs_unique
    ON app_order_notification_logs (order_id, event, channel)
  `);
}

/** Records that a message went out, so each one is sent once per order. */
export async function claimOrderNotification(orderId: string, event: string, channel: string) {
  await ensureOrderNotificationLog();
  const id = `${orderId}:${event}:${channel}`;

  if (prismaRuntimeInfo.provider === "postgresql") {
    const inserted = await prisma.$queryRawUnsafe<Array<{ id: string }>>(
      `
        INSERT INTO app_order_notification_logs (id, order_id, event, channel)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (order_id, event, channel) DO NOTHING
        RETURNING id
      `,
      id,
      orderId,
      event,
      channel,
    );
    return inserted.length > 0;
  }

  const inserted = await prisma.$executeRawUnsafe(
    `
      INSERT OR IGNORE INTO app_order_notification_logs (id, order_id, event, channel)
      VALUES (?, ?, ?, ?)
    `,
    id,
    orderId,
    event,
    channel,
  );
  return Number(inserted) > 0;
}

/** Undoes a claim when nothing went out, so a later attempt can try again. */
export async function releaseOrderNotification(orderId: string, event: string, channel: string) {
  await ensureOrderNotificationLog();
  const placeholders =
    prismaRuntimeInfo.provider === "postgresql" ? ["$1", "$2", "$3"] : ["?", "?", "?"];
  await prisma.$executeRawUnsafe(
    `DELETE FROM app_order_notification_logs WHERE order_id = ${placeholders[0]} AND event = ${placeholders[1]} AND channel = ${placeholders[2]}`,
    orderId,
    event,
    channel,
  );
}

/** The store's own address, or its first team member's when the store has none. */
export function storeAlertEmail(store: {
  email: string | null;
  members: { user: { email: string | null } | null }[];
}) {
  return (
    [store.email, ...store.members.map((member) => member.user?.email)]
      .map(cleanLine)
      .find((email) => email && !isGuestEmail(email)) || ""
  );
}

export async function notifyVendorOfPaidOrder(orderId: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      publicId: true,
      ozowReference: true,
      itemsJson: true,
      totalCents: true,
      deliveryFeeCents: true,
      vendorPayoutCents: true,
      paymentStatus: true,
      userId: true,
      vendor: {
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          ownerId: true,
          members: {
            select: { userId: true, user: { select: { email: true } } },
            take: 20,
          },
        },
      },
    },
  });

  const vendorPhone = cleanLine(order?.vendor?.phone);
  if (!order) return { delivered: false as const, reason: "missing-order" };

  const tasks: Promise<unknown>[] = [];
  let whatsappQueued = false;
  let pushQueued = false;
  let emailQueued = false;

  const parsed = parseOrderPayload(order.itemsJson);
  const siteUrl =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    process.env.NEXTAUTH_URL?.trim() ||
    "https://www.lethela.co.za";

  const orderRef = order.publicId || order.ozowReference || orderId;
  const cashOnDelivery = isCashOnDelivery(order.paymentStatus);
  const body = buildVendorOrderWhatsAppMessage({
    orderRef,
    vendorName: order.vendor.name,
    totalCents: order.totalCents,
    deliveryFeeCents: order.deliveryFeeCents,
    vendorPayoutCents: order.vendorPayoutCents,
    items: parsed.items,
    deliveryDetails: parsed.deliveryDetails,
    dashboardUrl: `${siteUrl.replace(/\/$/, "")}/vendors/dashboard`,
    cashOnDelivery,
  });

  if (hasWhatsAppChannel() && vendorPhone) {
    const claimed = await claimOrderNotification(orderId, "paid-order", "whatsapp");
    if (claimed) {
      whatsappQueued = true;
      tasks.push(sendTwilioWhatsApp({ to: vendorPhone, body }));
    }
  }

  // WhatsApp is optional, so a new order also reaches the store by email and bell.
  const vendorEmail = storeAlertEmail(order.vendor);
  if (vendorEmail && (await claimOrderNotification(orderId, "paid-order", "email-vendor"))) {
    emailQueued = true;
    tasks.push(
      settleWithin(
        sendEmail({
          to: vendorEmail,
          subject: `${cashOnDelivery ? "New order" : "New paid order"}: ${orderRef}`,
          text: body,
          html: linesToHtml(body.split("\n")),
        }),
        3000,
      ),
    );
  }

  const vendorUserIds = [
    order.vendor.ownerId,
    ...order.vendor.members.map((member) => member.userId),
  ].filter((value): value is string => Boolean(value));
  if (vendorUserIds.length > 0) {
    const claimed = await claimOrderNotification(orderId, "paid-order", "push-vendor");
    if (claimed) {
      pushQueued = true;
      tasks.push(
        settleWithin(
          createNotificationForUsers(vendorUserIds, {
            type: "order-new",
            title: cashOnDelivery ? "New order" : "New paid order",
            body: `${orderRef} is waiting for you to accept it.`,
            href: "/vendors/dashboard",
          }),
          3000,
        ),
        sendPushToUsers(vendorUserIds, "orderUpdatesEnabled", {
          title: cashOnDelivery ? "New order" : "New paid order",
          body: cashOnDelivery
            ? `${orderRef} is in your vendor dashboard. The customer pays the rider in cash.`
            : `${orderRef} is paid and ready in your vendor dashboard.`,
          url: "/vendors/dashboard",
          tag: `lethela-order-${orderRef}`,
        }),
      );
    }
  }

  if (order.userId) {
    const claimed = await claimOrderNotification(orderId, "paid-order", "push-customer");
    if (claimed) {
      pushQueued = true;
      tasks.push(
        notifyCustomerOfOrder(
          orderId,
          {
            title: cashOnDelivery ? "Order placed" : "Order paid",
            body: cashOnDelivery
              ? `${orderRef} is placed. Pay ${rand(order.totalCents)} in cash to the rider.`
              : `${orderRef} for ${rand(order.totalCents)} has been paid. We will keep you posted as it moves.`,
          },
          { whatsapp: false },
        ),
      );
    }
  }

  await Promise.allSettled(tasks);

  return {
    delivered: whatsappQueued || pushQueued || emailQueued,
    whatsappQueued,
    emailQueued,
    pushQueued,
  } as const;
}

const NOTHING_SENT = { sent: 0, failed: 0, total: 0 };

const CUSTOMER_EMAIL_STAGES: Record<string, string> = {
  ON_THE_WAY: "Your order is on the way",
  DELIVERED: "Your order was delivered",
};

export async function notifyOrderStatusPush(
  orderId: string,
  status: string,
  options: { alertAdmins?: boolean } = {},
) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: {
      publicId: true,
      ozowReference: true,
      userId: true,
      itemsJson: true,
      vendor: {
        select: {
          ownerId: true,
          members: {
            select: { userId: true },
            take: 20,
          },
        },
      },
    },
  });
  if (!order) return { sent: 0, failed: 0, total: 0 };

  // Riders were alerted about the order, so admins only hear when none could take it.
  if (status === "READY_FOR_PICKUP" && options.alertAdmins !== false) {
    await notifyAdminsOfOrder(orderId, "ready");
  }
  // Stores and riders only act on paid orders, so a cancelled one needs a refund.
  if (status === "CANCELLED") {
    await Promise.all([
      notifyAdminsOfOrder(orderId, "cancelled"),
      notifyCustomerOfCancellation(orderId),
    ]);
  }

  const orderRef = order.publicId || order.ozowReference || orderId;
  const label = status.replaceAll("_", " ").toLowerCase();
  const stage = parseErrand(order.itemsJson) ? ERRAND_STAGES[errandTrackingStatus(status)] : null;
  const customerBody = stage
    ? `${orderRef}: ${stage.label.toLowerCase()}. ${stage.detail}`
    : `${orderRef} is now ${label}.`;
  const vendorUserIds = [
    order.vendor.ownerId,
    ...order.vendor.members.map((member) => member.userId),
  ].filter((value): value is string => Boolean(value));

  const [vendorDelivery, customerDelivery] = await Promise.all([
    sendPushToUsers(vendorUserIds, "orderUpdatesEnabled", {
      title: "Order status updated",
      body: `${orderRef} is now ${label}.`,
      url: "/vendors/dashboard",
      tag: `lethela-order-${orderRef}`,
    }),
    // The stages a customer waits for also go out by email and bell, for phones without push.
    !order.userId
      ? NOTHING_SENT
      : CUSTOMER_EMAIL_STAGES[status]
        ? notifyCustomerOfOrder(
            orderId,
            { title: CUSTOMER_EMAIL_STAGES[status], body: customerBody },
            { whatsapp: false },
          ).then(() => NOTHING_SENT)
        : sendPushToUsers([order.userId], "orderUpdatesEnabled", {
            title: "Order status updated",
            body: customerBody,
            url: `/orders/${orderRef}`,
            tag: `lethela-order-${orderRef}`,
          }),
  ]);

  return {
    sent: vendorDelivery.sent + customerDelivery.sent,
    failed: vendorDelivery.failed + customerDelivery.failed,
    total: vendorDelivery.total + customerDelivery.total,
  };
}

type AdminOrderEvent =
  | "paid"
  | "ready"
  | "no-rider-accepted"
  | "cancelled"
  | "store-slow"
  | "rider-slow"
  | "errand-money"
  | "errand-refund";

const ADMIN_ORDER_ALERTS: Record<AdminOrderEvent, { title: string; action: string }> = {
  paid: { title: "New paid order", action: "Watch for the vendor to accept it." },
  ready: {
    title: "Order needs a rider",
    action: "No free rider is online to take it. Assign an approved rider now.",
  },
  cancelled: {
    title: "Order cancelled",
    action: "The customer has been told. Refund them.",
  },
  "store-slow": {
    title: "Store has not accepted an order",
    action: "Paid more than 15 minutes ago and the store was reminded. Call the store.",
  },
  "no-rider-accepted": {
    title: "No rider accepted an order",
    action: "Riders who are online were alerted but none accepted. Assign a rider now.",
  },
  "rider-slow": {
    title: "Rider has not collected an order",
    action: "Assigned more than 30 minutes ago and the rider was reminded. Call the rider.",
  },
  "errand-money": {
    title: "Send shopping money",
    action: "A rider accepted this request and can't shop until you send the money.",
  },
  "errand-refund": {
    title: "Refund unspent shopping money",
    action: "The shopping is done for less than the customer paid. Refund the difference.",
  },
};

const ERRAND_ORDER_ALERTS: Partial<Record<AdminOrderEvent, { title: string; action: string }>> = {
  paid: {
    title: "New buy-for-me request",
    action: "Riders nearby are being asked. When one accepts, send them the shopping money.",
  },
  ready: {
    title: "Buy-for-me request needs a rider",
    action: "No free rider is online to take it. Assign an approved rider now.",
  },
  "rider-slow": {
    title: "Buy-for-me request is taking long",
    action:
      "A rider accepted more than 30 minutes ago. Check the shopping money was sent, then call them.",
  },
};

// Cash on delivery: nothing was paid up front, so there is nothing to refund.
const CASH_ORDER_ALERTS: Partial<Record<AdminOrderEvent, { title: string; action: string }>> = {
  paid: {
    title: "New cash order",
    action: "The customer pays the rider in cash. Watch for the vendor to accept it.",
  },
  cancelled: {
    title: "Cash order cancelled",
    action: "The customer has been told. No refund is needed: it was cash on delivery.",
  },
};

// Riders are alerted automatically (src/lib/rider-offers.ts), so the admin team
// hears about every paid order, an order no rider took, an order the
// store or rider is sitting on, and, because refunds are manual, every cancelled order.
export async function notifyAdminsOfOrder(orderId: string, event: AdminOrderEvent) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: {
      publicId: true,
      ozowReference: true,
      totalCents: true,
      deliveryFeeCents: true,
      itemsJson: true,
      statusReason: true,
      paymentStatus: true,
      vendor: { select: { name: true } },
    },
  });
  if (!order) return { delivered: false as const };

  const orderRef = order.publicId || order.ozowReference || orderId;
  const errand = parseErrand(order.itemsJson);
  const storeName = cleanLine(pickupStore(order.vendor, order.itemsJson).name);
  const details = parseOrderPayload(order.itemsJson).deliveryDetails;
  const address = [details?.standNumber, details?.streetSection, details?.destinationSuburb]
    .map(cleanLine)
    .filter(Boolean)
    .join(", ");
  const { title, action } = isCashOnDelivery(order.paymentStatus)
    ? (CASH_ORDER_ALERTS[event] ?? ADMIN_ORDER_ALERTS[event])
    : errand
      ? (ERRAND_ORDER_ALERTS[event] ?? ADMIN_ORDER_ALERTS[event])
      : ADMIN_ORDER_ALERTS[event];
  const adminUrl = absoluteUrl("/admin?view=operations");
  const reason = event === "cancelled" ? cleanLine(order.statusReason) : "";
  const lines = [
    `${title}: ${orderRef}`,
    `${errand ? "Shop" : "Vendor"}: ${storeName}`,
    ...(errand ? [`Shopping money: up to ${rand(errand.budgetCents)}`] : []),
    ...(reason ? [`Reason: ${reason}`] : []),
    `Total: ${rand(order.totalCents)} (delivery ${rand(order.deliveryFeeCents)})`,
    `Deliver to: ${address || "See order"}`,
    action,
    `Open operations: ${adminUrl}`,
  ];
  const text = lines.join("\n");

  const emails = splitCsv(process.env.ADMIN_NOTIFICATION_EMAILS);
  const whatsapp = splitCsv(process.env.ADMIN_NOTIFICATION_WHATSAPP_TO)
    .map(normalizeWhatsAppRecipient)
    .filter(Boolean);
  const tasks: Promise<unknown>[] = [
    settleWithin(
      notifyStaff({
        type: `order-${event}`,
        title,
        body: `${orderRef} from ${storeName}. ${action}`,
        href: "/admin?view=operations",
      }),
      3000,
    ),
    settleWithin(
      sendPushToAdmins({
        title,
        body: `${orderRef} from ${storeName}. ${action}`,
        url: "/admin?view=operations",
        tag: `lethela-admin-order-${orderRef}`,
      }),
      3000,
    ),
  ];
  if (emails.length > 0) {
    tasks.push(
      settleWithin(
        sendEmail({
          to: emails,
          subject: `${title}: ${orderRef}`,
          text,
          html: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#111827">${lines
            .map((line) => `<p style="margin:0 0 6px">${escapeHtml(line)}</p>`)
            .join("")}</div>`,
        }),
        3000,
      ),
    );
  }
  if (hasWhatsAppChannel() && whatsapp.length > 0) {
    tasks.push(settleWithin(sendTwilioWhatsApp({ to: whatsapp, body: text }), 3000));
  }

  await Promise.all(tasks);
  return { delivered: true as const };
}

// Dispatch is manual, so a rider only hears about a delivery when we tell them.
export async function notifyRiderOfAssignment(orderId: string, riderApplicationId: string) {
  const [order, rider] = await Promise.all([
    prisma.order.findUnique({
      where: { id: orderId },
      select: {
        publicId: true,
        ozowReference: true,
        itemsJson: true,
        deliveryFeeCents: true,
        riderTipCents: true,
        riderPayoutCents: true,
        totalCents: true,
        paymentStatus: true,
        vendor: { select: { name: true, address: true, suburb: true, city: true } },
      },
    }),
    prisma.riderApplication.findUnique({
      where: { id: riderApplicationId },
      select: { email: true, phone: true, userId: true },
    }),
  ]);
  if (!order || !rider) return { delivered: false as const };
  if (!(await claimOrderNotification(orderId, `rider-assigned:${riderApplicationId}`, "rider"))) {
    return { delivered: false as const };
  }

  const orderRef = order.publicId || order.ozowReference || orderId;
  const store = pickupStore(order.vendor, order.itemsJson);
  const vendorName = cleanLine(store.name);
  const isErrand = Boolean(parseErrand(order.itemsJson));
  const text = buildRiderAssignmentMessage({
    orderRef,
    vendorName,
    pickupAddress: joinAddress(store.address, store.suburb, store.city),
    dropoff: riderDropoff(order.itemsJson),
    earnCents: order.riderPayoutCents || order.deliveryFeeCents + (order.riderTipCents || 0),
    dashboardUrl: absoluteUrl("/rider/dashboard"),
    collectCashCents: isCashOnDelivery(order.paymentStatus) ? order.totalCents : 0,
    isErrand,
  });
  const summary = isErrand
    ? `${orderRef}: buy at ${vendorName}. Wait for the shopping money first.`
    : `${orderRef}: collect from ${vendorName}.`;
  const email = cleanLine(rider.email);
  const phone = cleanLine(rider.phone);

  const tasks: Promise<unknown>[] = [];
  if (rider.userId) {
    tasks.push(
      settleWithin(
        createNotification({
          userId: rider.userId,
          type: "rider-assigned",
          title: "New delivery",
          body: summary,
          href: "/rider/dashboard",
        }),
        3000,
      ),
      settleWithin(
        sendPushToUsers([rider.userId], "orderUpdatesEnabled", {
          title: "New delivery",
          body: summary,
          url: "/rider/dashboard",
          tag: `lethela-rider-${orderRef}`,
        }),
        3000,
      ),
    );
  }
  if (email) {
    tasks.push(
      settleWithin(
        sendEmail({
          to: email,
          subject: `New delivery for you: ${orderRef}`,
          text,
          html: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#111827">${text
            .split("\n")
            .map((line) => `<p style="margin:0 0 6px">${escapeHtml(line)}</p>`)
            .join("")}</div>`,
        }),
        3000,
      ),
    );
  }
  if (hasWhatsAppChannel() && phone) {
    tasks.push(settleWithin(sendTwilioWhatsApp({ to: phone, body: text }), 3000));
  }

  await Promise.all(tasks);
  return { delivered: true as const };
}

function linesToHtml(lines: string[]) {
  return `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#111827">${lines
    .map((line) => `<p style="margin:0 0 6px">${escapeHtml(line)}</p>`)
    .join("")}</div>`;
}

export function buildCustomerCancellationMessage(input: {
  orderRef: string;
  vendorName: string;
  reason: string;
  paid: boolean;
  totalCents: number;
  orderUrl: string;
  /** Buy for me: the goods were already bought, so the refund is not simply everything paid. */
  alreadyBought?: boolean;
}) {
  return [
    `Sorry, your Lethela order ${input.orderRef} from ${input.vendorName} has been cancelled.`,
    input.reason ? `Reason: ${input.reason}` : "",
    input.alreadyBought
      ? "Your items were already bought, so we will contact you about your money."
      : "",
    input.paid && !input.alreadyBought
      ? `You paid ${rand(input.totalCents)}. We will refund you and let you know when it is done.`
      : "",
    `Order details: ${input.orderUrl}`,
  ]
    .filter(Boolean)
    .join("\n");
}

// Without this the customer only learns about a cancelled order if they open it.
export async function notifyCustomerOfCancellation(orderId: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: {
      publicId: true,
      ozowReference: true,
      itemsJson: true,
      totalCents: true,
      paymentStatus: true,
      statusReason: true,
      userId: true,
      user: { select: { email: true } },
      vendor: { select: { name: true } },
    },
  });
  if (!order) return { delivered: false as const };
  if (!(await claimOrderNotification(orderId, "cancelled", "customer"))) {
    return { delivered: false as const };
  }

  const orderRef = order.publicId || order.ozowReference || orderId;
  const details = parseOrderPayload(order.itemsJson).deliveryDetails;
  const text = buildCustomerCancellationMessage({
    orderRef,
    vendorName: cleanLine(pickupStore(order.vendor, order.itemsJson).name),
    alreadyBought: Boolean(parseErrand(order.itemsJson)?.purchase),
    reason: cleanLine(order.statusReason),
    paid: isOnlinePaid(order.paymentStatus),
    totalCents: order.totalCents,
    orderUrl: absoluteUrl(`/orders/${orderRef}`),
  });
  // Guests have a placeholder address that no mail server accepts.
  const email = isGuestEmail(order.user?.email) ? "" : cleanLine(order.user?.email);
  const phone = cleanLine(details?.whatsappNumber) || cleanLine(details?.customerPhone);

  const tasks: Promise<unknown>[] = [];
  if (order.userId) {
    tasks.push(
      settleWithin(
        createNotification({
          userId: order.userId,
          type: "order-cancelled",
          title: "Order cancelled",
          body: text.split("\n").slice(0, 3).join(" "),
          href: `/orders/${orderRef}`,
        }),
        3000,
      ),
    );
  }
  if (email) {
    tasks.push(
      settleWithin(
        sendEmail({
          to: email,
          subject: `Your Lethela order ${orderRef} was cancelled`,
          text,
          html: linesToHtml(text.split("\n")),
        }),
        3000,
      ),
    );
  }
  if (hasWhatsAppChannel() && phone) {
    tasks.push(settleWithin(sendTwilioWhatsApp({ to: phone, body: text }), 3000));
  }

  await Promise.all(tasks);
  return { delivered: true as const };
}

type OrderMessage = { title: string; body: string };

/** Tells the customer something about their order by bell, push, email and WhatsApp. */
export async function notifyCustomerOfOrder(
  orderId: string,
  message: OrderMessage,
  // WhatsApp costs money for each message, so everyday updates leave it out.
  options: { whatsapp?: boolean } = {},
) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: {
      publicId: true,
      ozowReference: true,
      itemsJson: true,
      userId: true,
      user: { select: { email: true } },
    },
  });
  if (!order) return;
  const orderRef = order.publicId || order.ozowReference || orderId;
  const details = parseOrderPayload(order.itemsJson).deliveryDetails;
  await sendOrderMessage(message, {
    userId: order.userId,
    // Guests have a placeholder address that no mail server accepts.
    email: isGuestEmail(order.user?.email) ? "" : cleanLine(order.user?.email),
    phone:
      options.whatsapp === false
        ? ""
        : cleanLine(details?.whatsappNumber) || cleanLine(details?.customerPhone),
    type: "order-update",
    href: `/orders/${orderRef}`,
  });
}

/** Tells a store something about one of its orders. */
export async function notifyStoreOfOrder(orderId: string, message: OrderMessage) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: {
      vendor: {
        select: {
          email: true,
          ownerId: true,
          members: { select: { userId: true, user: { select: { email: true } } }, take: 20 },
        },
      },
    },
  });
  if (!order) return;
  const { vendor } = order;
  const userId = vendor.ownerId ?? vendor.members[0]?.userId ?? null;
  await sendOrderMessage(message, {
    userId,
    email: storeAlertEmail(vendor),
    phone: "",
    type: "store-update",
    href: "/vendors/dashboard",
  });
}

/** Tells a rider something about an order they have. */
export async function notifyRiderOfOrder(
  orderId: string,
  riderApplicationId: string,
  message: OrderMessage,
) {
  const rider = await prisma.riderApplication.findUnique({
    where: { id: riderApplicationId },
    select: { email: true, phone: true, userId: true },
  });
  if (!rider) return;
  await sendOrderMessage(message, {
    userId: rider.userId,
    email: cleanLine(rider.email),
    phone: cleanLine(rider.phone),
    type: "rider-update",
    href: "/rider/dashboard",
  });
}

async function sendOrderMessage(
  message: OrderMessage,
  to: { userId: string | null; email: string; phone: string; type: string; href: string },
) {
  const text = `${message.title}\n${message.body}\n${absoluteUrl(to.href)}`;
  const tasks: Promise<unknown>[] = [];
  if (to.userId) {
    tasks.push(
      settleWithin(
        createNotification({ userId: to.userId, type: to.type, href: to.href, ...message }),
        3000,
      ),
      settleWithin(
        sendPushToUsers([to.userId], "orderUpdatesEnabled", {
          ...message,
          url: to.href,
          tag: `lethela-${to.type}-${to.href}`,
        }),
        3000,
      ),
    );
  }
  if (to.email) {
    tasks.push(
      settleWithin(
        sendEmail({
          to: to.email,
          subject: message.title,
          text,
          html: linesToHtml(text.split("\n")),
        }),
        3000,
      ),
    );
  }
  if (hasWhatsAppChannel() && to.phone) {
    tasks.push(settleWithin(sendTwilioWhatsApp({ to: to.phone, body: text }), 3000));
  }
  await Promise.all(tasks);
}

/** Reminds a store about a paid order it has not accepted yet. */
export async function remindStoreOfPaidOrder(orderId: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: {
      publicId: true,
      ozowReference: true,
      vendor: {
        select: {
          name: true,
          email: true,
          phone: true,
          ownerId: true,
          members: { select: { userId: true, user: { select: { email: true } } }, take: 20 },
        },
      },
    },
  });
  if (!order) return { delivered: false as const };

  const orderRef = order.publicId || order.ozowReference || orderId;
  const dashboardUrl = absoluteUrl("/vendors/dashboard");
  const text = [
    `Reminder: Lethela order ${orderRef} is paid and waiting for ${cleanLine(order.vendor.name)} to accept it.`,
    "Please accept it, or decline it with a reason so we can refund the customer.",
    `Dashboard: ${dashboardUrl}`,
  ].join("\n");
  const vendorUserIds = [
    order.vendor.ownerId,
    ...order.vendor.members.map((member) => member.userId),
  ].filter((value): value is string => Boolean(value));
  const email = storeAlertEmail(order.vendor);
  const phone = cleanLine(order.vendor.phone);

  const tasks: Promise<unknown>[] = [];
  if (vendorUserIds.length > 0) {
    tasks.push(
      settleWithin(
        createNotificationForUsers(vendorUserIds, {
          type: "order-waiting",
          title: "Order waiting for you",
          body: `${orderRef} is paid and waiting for you to accept it.`,
          href: "/vendors/dashboard",
        }),
        3000,
      ),
      settleWithin(
        sendPushToUsers(vendorUserIds, "orderUpdatesEnabled", {
          title: "Order waiting for you",
          body: `${orderRef} is paid and waiting for you to accept it.`,
          url: "/vendors/dashboard",
          tag: `lethela-order-${orderRef}`,
        }),
        3000,
      ),
    );
  }
  if (email) {
    tasks.push(
      settleWithin(
        sendEmail({
          to: email,
          subject: `Order waiting for you: ${orderRef}`,
          text,
          html: linesToHtml(text.split("\n")),
        }),
        3000,
      ),
    );
  }
  if (hasWhatsAppChannel() && phone) {
    tasks.push(settleWithin(sendTwilioWhatsApp({ to: phone, body: text }), 3000));
  }

  await Promise.all(tasks);
  return { delivered: true as const };
}

/** Reminds the assigned rider to collect an order, or decline it so another rider can. */
export async function remindRiderOfPickup(orderId: string, riderApplicationId: string) {
  const [order, rider] = await Promise.all([
    prisma.order.findUnique({
      where: { id: orderId },
      select: {
        publicId: true,
        ozowReference: true,
        itemsJson: true,
        vendor: { select: { name: true, address: true, suburb: true, city: true } },
      },
    }),
    prisma.riderApplication.findUnique({
      where: { id: riderApplicationId },
      select: { email: true, phone: true, userId: true },
    }),
  ]);
  if (!order || !rider) return { delivered: false as const };

  const orderRef = order.publicId || order.ozowReference || orderId;
  const store = pickupStore(order.vendor, order.itemsJson);
  const vendorName = cleanLine(store.name);
  const dashboardUrl = absoluteUrl("/rider/dashboard");
  const text = [
    `Reminder: please collect Lethela order ${orderRef} from ${joinAddress(vendorName, store.address, store.suburb, store.city)}.`,
    "If you can't take it, tap Decline assignment so another rider gets it.",
    `Dashboard: ${dashboardUrl}`,
  ].join("\n");
  const summary = `Please collect ${orderRef} from ${vendorName}, or decline it.`;
  const email = cleanLine(rider.email);
  const phone = cleanLine(rider.phone);

  const tasks: Promise<unknown>[] = [];
  if (rider.userId) {
    tasks.push(
      settleWithin(
        createNotification({
          userId: rider.userId,
          type: "rider-reminder",
          title: "Delivery waiting for you",
          body: summary,
          href: "/rider/dashboard",
        }),
        3000,
      ),
      settleWithin(
        sendPushToUsers([rider.userId], "orderUpdatesEnabled", {
          title: "Delivery waiting for you",
          body: summary,
          url: "/rider/dashboard",
          tag: `lethela-rider-${orderRef}`,
        }),
        3000,
      ),
    );
  }
  if (email) {
    tasks.push(
      settleWithin(
        sendEmail({
          to: email,
          subject: `Delivery waiting for you: ${orderRef}`,
          text,
          html: linesToHtml(text.split("\n")),
        }),
        3000,
      ),
    );
  }
  if (hasWhatsAppChannel() && phone) {
    tasks.push(settleWithin(sendTwilioWhatsApp({ to: phone, body: text }), 3000));
  }

  await Promise.all(tasks);
  return { delivered: true as const };
}

export function buildRiderOfferMessage(input: {
  orderRef: string;
  vendorName: string;
  pickupAddress: string;
  dropoffArea: string;
  distanceKm: number | null;
  earnCents: number;
  dashboardUrl: string;
  collectCashCents?: number;
  isErrand?: boolean;
}) {
  return [
    `New Lethela delivery request near you: ${input.orderRef}`,
    `${input.isErrand ? "Buy at" : "Collect from"}: ${joinAddress(input.vendorName, input.pickupAddress) || "See your dashboard"}${
      input.distanceKm !== null ? ` (${input.distanceKm.toFixed(1)} km from you)` : ""
    }`,
    input.dropoffArea ? `Deliver to: ${input.dropoffArea}` : "",
    cashLine(input.collectCashCents),
    input.isErrand ? ERRAND_RIDER_LINE : "",
    `You earn: ${rand(input.earnCents)}`,
    "Other riders nearby got this request too. The first rider to tap Accept gets it.",
    `Accept here: ${input.dashboardUrl}`,
  ]
    .filter(Boolean)
    .join("\n");
}

// The customer's name, phone and exact address only go to the rider who accepts.
export async function notifyRiderOfOffer(
  orderId: string,
  riderApplicationId: string,
  distanceKm: number | null,
) {
  const [order, rider] = await Promise.all([
    prisma.order.findUnique({
      where: { id: orderId },
      select: {
        publicId: true,
        ozowReference: true,
        itemsJson: true,
        deliveryFeeCents: true,
        riderTipCents: true,
        riderPayoutCents: true,
        totalCents: true,
        paymentStatus: true,
        vendor: { select: { name: true, address: true, suburb: true, city: true } },
      },
    }),
    prisma.riderApplication.findUnique({
      where: { id: riderApplicationId },
      select: { email: true, phone: true, userId: true },
    }),
  ]);
  if (!order || !rider) return { delivered: false as const };

  const orderRef = order.publicId || order.ozowReference || orderId;
  const store = pickupStore(order.vendor, order.itemsJson);
  const vendorName = cleanLine(store.name);
  const isErrand = Boolean(parseErrand(order.itemsJson));
  const earnCents = order.riderPayoutCents || order.deliveryFeeCents + (order.riderTipCents || 0);
  const text = buildRiderOfferMessage({
    orderRef,
    vendorName,
    pickupAddress: joinAddress(store.address, store.suburb, store.city),
    dropoffArea: cleanLine(parseOrderPayload(order.itemsJson).deliveryDetails?.destinationSuburb),
    distanceKm,
    earnCents,
    dashboardUrl: absoluteUrl("/rider/dashboard"),
    collectCashCents: isCashOnDelivery(order.paymentStatus) ? order.totalCents : 0,
    isErrand,
  });
  const summary = `${isErrand ? "Shop at" : "Collect from"} ${vendorName}, earn ${rand(earnCents)}.${
    isCashOnDelivery(order.paymentStatus) ? ` Cash order: collect ${rand(order.totalCents)}.` : ""
  } First to accept gets it.`;
  const email = cleanLine(rider.email);
  const phone = cleanLine(rider.phone);

  const tasks: Promise<unknown>[] = [];
  if (rider.userId) {
    tasks.push(
      settleWithin(
        createNotification({
          userId: rider.userId,
          type: "rider-offer",
          title: "Delivery request near you",
          body: summary,
          href: "/rider/dashboard",
        }),
        3000,
      ),
      settleWithin(
        sendPushToUsers([rider.userId], "orderUpdatesEnabled", {
          title: "Delivery request near you",
          body: summary,
          url: "/rider/dashboard",
          tag: `lethela-rider-offer-${orderRef}`,
        }),
        3000,
      ),
    );
  }
  if (email) {
    tasks.push(
      settleWithin(
        sendEmail({
          to: email,
          subject: `Delivery request near you: ${orderRef}`,
          text,
          html: linesToHtml(text.split("\n")),
        }),
        3000,
      ),
    );
  }
  if (hasWhatsAppChannel() && phone) {
    tasks.push(settleWithin(sendTwilioWhatsApp({ to: phone, body: text }), 3000));
  }

  await Promise.all(tasks);
  return { delivered: true as const };
}
