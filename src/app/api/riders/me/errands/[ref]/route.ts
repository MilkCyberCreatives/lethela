import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { findErrandOrder, recordPurchase } from "@/lib/errand-orders";
import { getOrderRealtimeChannel } from "@/lib/order-tracking-access";
import { pusherServer } from "@/lib/pusher-server";
import { checkRateLimit } from "@/lib/rate-limit";
import { currentRider } from "@/lib/rider-session";

const BodySchema = z.object({
  spentCents: z.number().int().positive(),
  slipPath: z.string().trim().min(10).max(260),
  note: z.string().trim().max(300).optional().default(""),
});

type Params = { params: Promise<{ ref: string }> };

/** The rider adds the till slip and what it came to, once they have paid the shop. */
export async function POST(req: NextRequest, { params }: Params) {
  const limited = await checkRateLimit({
    key: "errand-purchase",
    limit: 30,
    windowMs: 15 * 60 * 1000,
    headers: req.headers,
  });
  if (!limited.ok) {
    return NextResponse.json({ ok: false, error: "Too many requests." }, { status: 429 });
  }
  const [session, rider] = await Promise.all([auth().catch(() => null), currentRider()]);
  if (!session?.user?.id || !rider || rider.status !== "APPROVED") {
    return NextResponse.json({ ok: false, error: "Rider access required." }, { status: 401 });
  }
  const parsed = BodySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Add a photo of the till slip and the total on it." },
      { status: 400 },
    );
  }
  // Only a private file this rider uploaded themselves counts as the slip.
  const ownUpload = new RegExp(
    `^private/(?:rider|user)-uploads/${session.user.id}/[\\w-]+\\.\\w+$`,
  );
  if (!ownUpload.test(parsed.data.slipPath)) {
    return NextResponse.json(
      { ok: false, error: "Upload the till slip photo again." },
      { status: 400 },
    );
  }
  const found = await findErrandOrder((await params).ref);
  if (!found) return NextResponse.json({ ok: false, error: "Order not found." }, { status: 404 });

  const result = await recordPurchase(found, { riderId: rider.id, ...parsed.data });
  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
  }
  try {
    await pusherServer.trigger(getOrderRealtimeChannel(found.order.publicId), "status", {
      status: "PICKED_UP",
      at: new Date().toISOString(),
    });
  } catch {
    // realtime may be off; the tracking page also refreshes on its own
  }
  return NextResponse.json({ ok: true });
}
