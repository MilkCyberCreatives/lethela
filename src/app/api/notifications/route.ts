import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { listNotifications, markNotificationsRead } from "@/lib/notifications";
import { checkRateLimit } from "@/lib/rate-limit";
import { scheduleOrderSweep } from "@/lib/order-automation";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ ok: false, error: "Sign in required." }, { status: 401 });
  }

  // Every open dashboard checks the bell each minute, which keeps the order sweep running.
  scheduleOrderSweep();
  // The bell must never break a dashboard: on a database error it shows nothing new.
  const { items, unreadCount } = await listNotifications(session.user.id).catch((error) => {
    console.error("[notifications] list failed", error);
    return { items: [], unreadCount: 0 };
  });
  return NextResponse.json(
    { ok: true, notifications: items, unreadCount },
    { headers: { "cache-control": "private, no-store" } },
  );
}

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ ok: false, error: "Sign in required." }, { status: 401 });
  }

  const limited = await checkRateLimit({
    key: "notifications-mark-read",
    limit: 120,
    windowMs: 60_000,
    headers: request.headers,
  });
  if (!limited.ok) {
    return NextResponse.json(
      { ok: false, error: "Too many requests." },
      { status: 429, headers: { "retry-after": String(limited.retryAfterSec) } },
    );
  }

  const payload = await request.json().catch(() => ({}));
  const id = typeof payload?.id === "string" ? payload.id : undefined;
  const all = payload?.all === true;

  if (!id && !all) {
    return NextResponse.json({ ok: false, error: "Provide an id or all: true." }, { status: 400 });
  }

  const result = await markNotificationsRead(session.user.id, { id, all });
  const { unreadCount } = await listNotifications(session.user.id);
  return NextResponse.json({ ok: true, updated: result.count, unreadCount });
}
