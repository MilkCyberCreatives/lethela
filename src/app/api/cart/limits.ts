import { NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/rate-limit";

export async function quoteCartLimit(req: Request) {
  const limited = await checkRateLimit({
    key: "cart-quote",
    limit: 60,
    windowMs: 60_000,
    headers: req.headers,
  });
  if (limited.ok) return null;
  return NextResponse.json(
    { ok: false, error: "Too many requests. Try again shortly." },
    { status: 429, headers: { "Retry-After": String(limited.retryAfterSec) } },
  );
}
