import { NextRequest, NextResponse } from "next/server";
import { getTrendingLiquorProducts } from "@/lib/trending-liquor";

export const dynamic = "force-dynamic";

// Drinks are only sent after the visitor confirms they are 18 or older (the same `age_verified`
// cookie the liquor aisle's age gate sets), so no liquor reaches a page before that check.
export async function GET(req: NextRequest) {
  if (req.cookies.get("age_verified")?.value !== "1") {
    return NextResponse.json(
      { ok: false, error: "Confirm you are 18 or older to see drinks." },
      { status: 403, headers: { "cache-control": "no-store" } },
    );
  }

  const items = await getTrendingLiquorProducts(16);
  return NextResponse.json(
    { ok: true, items },
    { headers: { "cache-control": "private, max-age=300" } },
  );
}
