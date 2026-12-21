// /src/app/api/ai/semantic-search/route.ts
import { NextResponse } from "next/server";
import { searchCatalogDetailed } from "@/lib/search";
import { checkRateLimit } from "@/lib/rate-limit";

// Type-ahead: one request per pause in typing, so the limit is generous. Many township
// customers share one mobile-network address, and results are cached for a minute.
export async function POST(req: Request) {
  const limited = await checkRateLimit({
    key: "ai-semantic-search",
    limit: 180,
    windowMs: 60_000,
    headers: req.headers,
  });
  if (!limited.ok) {
    return NextResponse.json(
      { ok: false, error: "Too many semantic search requests. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(limited.retryAfterSec) } },
    );
  }

  const { q } = await req.json().catch(() => ({ q: "" }));
  const query = String(q || "")
    .trim()
    .slice(0, 180);

  if (!query) {
    return NextResponse.json({ ok: true, q: "", results: [] });
  }

  const { hits, correctedQuery } = await searchCatalogDetailed(query, { limit: 8 });
  // Liquor stays out of suggestions until the customer has confirmed they are 18 or older, as
  // in the drinks slider. The results page then asks for that confirmation.
  const ageVerified = /(?:^|;\s*)age_verified=1(?:;|$)/.test(req.headers.get("cookie") || "");
  const results = ageVerified ? hits : hits.filter((hit) => !hit.isAlcohol);
  const hiddenLiquor = hits.length - results.length;
  return NextResponse.json({
    ok: true,
    q: query,
    correctedQuery,
    hiddenLiquor,
    results: results.map((row) => ({
      id: row.id,
      kind: row.kind,
      title: row.title,
      image: row.image,
      slug: row.slug,
      vendorName: row.vendorName,
      subtitle: row.subtitle,
      score: Number(row.score.toFixed(4)),
      priceCents: row.priceCents,
      isAlcohol: row.isAlcohol,
      href: row.href,
    })),
  });
}
