import { NextRequest, NextResponse } from "next/server";
import { ErrandQuoteSchema, errandFieldProblem, quoteErrand } from "@/lib/errand-checkout";
import { checkRateLimit } from "@/lib/rate-limit";

export async function POST(req: NextRequest) {
  const limited = await checkRateLimit({
    key: "errand-quote",
    limit: 30,
    windowMs: 60_000,
    headers: req.headers,
  });
  if (!limited.ok) {
    return NextResponse.json(
      { ok: false, error: "Too many requests. Please wait a minute and try again." },
      { status: 429, headers: { "retry-after": String(limited.retryAfterSec) } },
    );
  }
  const parsed = ErrandQuoteSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: errandFieldProblem(parsed.error) },
      { status: 400 },
    );
  }
  const quote = await quoteErrand(parsed.data);
  if (!quote.ok) return NextResponse.json(quote, { status: 422 });
  return NextResponse.json({
    ok: true,
    distanceKm: quote.distanceKm,
    budgetCents: quote.budgetCents,
    serviceFeeCents: quote.serviceFeeCents,
    deliveryCents: quote.deliveryCents,
    riderTipCents: quote.riderTipCents,
    totalCents: quote.totalCents,
  });
}
