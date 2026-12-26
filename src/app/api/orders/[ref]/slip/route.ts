import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { findErrandOrder } from "@/lib/errand-orders";
import { verifyOrderTrackingToken } from "@/lib/order-tracking-access";
import { checkRateLimit } from "@/lib/rate-limit";
import { readPrivateStoredFile } from "@/server/supabase";

type Params = { params: Promise<{ ref: string }> };

const CONTENT_TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".pdf": "application/pdf",
};

/** The till slip of a buy-for-me order, for the customer who paid for it. */
export async function GET(req: NextRequest, { params }: Params) {
  const limited = await checkRateLimit({
    key: "errand-slip",
    limit: 30,
    windowMs: 15 * 60 * 1000,
    headers: req.headers,
  });
  if (!limited.ok) {
    return NextResponse.json({ ok: false, error: "Too many requests." }, { status: 429 });
  }
  const notFound = NextResponse.json({ ok: false, error: "Slip not found." }, { status: 404 });
  const found = await findErrandOrder((await params).ref);
  const slipPath = found?.errand.purchase?.slipPath;
  if (!found || !slipPath) return notFound;

  const token = req.nextUrl.searchParams.get("t")?.trim() || "";
  if (!verifyOrderTrackingToken(token, found.order.publicId)) {
    const session = await auth().catch(() => null);
    const own = session?.user?.id
      ? await prisma.order.count({ where: { id: found.order.id, userId: session.user.id } })
      : 0;
    if (!own) return notFound;
  }
  try {
    const data = await readPrivateStoredFile(slipPath);
    const extension = path.extname(slipPath).toLowerCase();
    return new NextResponse(new Uint8Array(data), {
      headers: {
        "content-type": CONTENT_TYPES[extension] || "application/octet-stream",
        "content-disposition": `inline; filename="slip-${found.order.publicId}${extension}"`,
        "cache-control": "private, no-store, max-age=0",
        "x-content-type-options": "nosniff",
      },
    });
  } catch {
    return notFound;
  }
}
