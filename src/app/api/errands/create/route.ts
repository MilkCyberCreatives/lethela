import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { hasDoorDetails } from "@/lib/checkout-details";
import { ErrandQuoteSchema, errandFieldProblem, quoteErrand } from "@/lib/errand-checkout";
import { errandStoreId } from "@/lib/errand-orders";
import {
  ERRAND_SUBSTITUTIONS,
  ERRANDS_CLOSED_MESSAGE,
  errandHoursLabel,
  errandsOpenAt,
  type Errand,
  type ErrandSubstitution,
} from "@/lib/errands";
import { rememberGuestCustomer } from "@/lib/guest-customers";
import { canBypassOrderingPause, isOrderingPausedFor } from "@/lib/ordering";
import { createOrderTrackingToken } from "@/lib/order-tracking-access";
import { buildOzowRedirectUrl, createOrderReference } from "@/lib/ozow";
import { checkRateLimit } from "@/lib/rate-limit";
import { prisma } from "@/server/db";
import { withSentryRoute } from "@/server/withSentryRoute";

const BodySchema = ErrandQuoteSchema.extend({
  checkoutKey: z.string().uuid(),
  customerName: z.string().trim().min(2).max(120),
  customerPhone: z.string().trim().min(8).max(40),
  standNumber: z.string().trim().max(120).optional().default(""),
  streetSection: z.string().trim().max(120).optional().default(""),
  landmark: z.string().trim().max(180).optional().default(""),
  substitution: z.enum(
    Object.keys(ERRAND_SUBSTITUTIONS) as [ErrandSubstitution, ...ErrandSubstitution[]],
  ),
  /** The customer agreed that Lethela buys these items for them, with the money they pay now. */
  agreed: z.literal(true),
  totalCents: z.number().int().positive(),
});

function refuse(error: string, status: number) {
  return NextResponse.json({ ok: false, error }, { status });
}

// Takes a buy-for-me request to Ozow. Nothing is bought, and no rider is asked, until Ozow
// confirms the payment (src/app/api/payments/ozow/notify/route.ts).
export const POST = withSentryRoute(async (req: NextRequest) => {
  const limited = await checkRateLimit({
    key: "errand-create",
    limit: 20,
    windowMs: 60_000,
    headers: req.headers,
  });
  if (!limited.ok) return refuse("Too many requests. Please wait a minute and try again.", 429);

  const session = await auth();
  if (isOrderingPausedFor(session?.user?.role)) return refuse(ERRANDS_CLOSED_MESSAGE, 503);
  if (!errandsOpenAt(new Date()) && !canBypassOrderingPause(session?.user?.role)) {
    return refuse(`Our riders shop from ${errandHoursLabel()}. Please come back then.`, 409);
  }

  const parsed = BodySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return refuse(errandFieldProblem(parsed.error), 400);
  const input = parsed.data;
  if (!hasDoorDetails(input)) {
    return refuse("Add your stand number, street or a landmark so the rider can find you.", 400);
  }

  const siteCode = process.env.OZOW_SITE_CODE || "";
  const privateKey = process.env.OZOW_PRIVATE_KEY || "";
  if (!siteCode || !privateKey) {
    return refuse("Online payment is not available right now. Please try again shortly.", 503);
  }

  const quote = await quoteErrand(input);
  if (!quote.ok) return refuse(quote.error, 422);
  if (quote.totalCents !== input.totalCents) {
    return refuse("The total has changed. Please check it again before you pay.", 409);
  }

  const { budgetCents, serviceFeeCents, deliveryCents, riderTipCents, totalCents } = quote;
  const errand: Errand = {
    shopName: input.shopName,
    shopArea: input.shopArea,
    shopLat: quote.shop.lat,
    shopLng: quote.shop.lng,
    substitution: input.substitution,
    budgetCents,
    serviceFeeCents,
    agreedAt: new Date().toISOString(),
  };
  const userId =
    session?.user?.id ??
    (await rememberGuestCustomer({ name: input.customerName, phone: input.customerPhone }));
  const reference = createOrderReference();
  const vendorId = await errandStoreId();
  const order = await prisma.order.upsert({
    where: { checkoutKey: input.checkoutKey },
    update: {},
    create: {
      publicId: reference,
      ozowReference: reference,
      checkoutKey: input.checkoutKey,
      userId,
      vendorId,
      itemsJson: JSON.stringify({
        items: input.lines,
        deliveryDetails: {
          customerName: input.customerName,
          customerPhone: input.customerPhone,
          whatsappNumber: "",
          standNumber: input.standNumber,
          streetSection: input.streetSection,
          landmark: input.landmark,
          destinationSuburb: input.destinationSuburb,
          deliveryNotes: input.notes,
          deliveryDistanceKm: quote.distanceKm,
        },
        errand,
      }),
      subtotalCents: budgetCents + serviceFeeCents,
      deliveryFeeCents: deliveryCents,
      distanceKm: quote.distanceKm,
      riderTipCents,
      riderPayoutCents: deliveryCents + riderTipCents,
      // The shop is paid at the till, so Lethela owes no store anything for this order.
      vendorPayoutCents: 0,
      platformFeeCents: serviceFeeCents,
      totalCents,
      amountCents: totalCents,
      status: "PENDING_PAYMENT",
      paymentStatus: "PENDING",
      customerLat: quote.home.lat,
      customerLng: quote.home.lng,
    },
    select: { publicId: true, vendorId: true, totalCents: true, paymentStatus: true },
  });
  if (order.vendorId !== vendorId || order.totalCents !== totalCents) {
    return refuse("This request has changed. Please refresh the page and try again.", 409);
  }

  const ref = order.publicId;
  const base = req.nextUrl.origin;
  const token = encodeURIComponent(createOrderTrackingToken(ref));
  const successUrl = `${base}/checkout/success?ref=${encodeURIComponent(ref)}&t=${token}`;
  // Pressing Pay again after paying must never charge twice.
  if (order.paymentStatus === "PAID") {
    return NextResponse.json({ ok: true, redirectUrl: successUrl, ref, alreadyPaid: true });
  }
  const cancelUrl = `${base}/buy-for-me?payment=cancelled`;
  return NextResponse.json({
    ok: true,
    ref,
    redirectUrl: buildOzowRedirectUrl({
      siteCode,
      privateKey,
      amountCents: totalCents,
      transactionReference: ref,
      bankReference: "Lethela buy for me",
      successUrl,
      cancelUrl,
      errorUrl: cancelUrl,
      notifyUrl: `${base}/api/payments/ozow/notify`,
      isTest: process.env.OZOW_IS_TEST === "true",
    }),
  });
});
