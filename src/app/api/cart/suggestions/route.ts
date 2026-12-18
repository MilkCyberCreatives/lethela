import { NextResponse } from "next/server";
import { quoteCartLimit } from "@/app/api/cart/limits";
import { storeAddOnCandidates } from "@/lib/cart-pricing";
import { pickSuggestions } from "@/lib/cart-suggestions";

// Drinks, mixers, ice and snacks from the same store, to add before paying.
export async function GET(req: Request) {
  const limited = await quoteCartLimit(req);
  if (limited) return limited;
  const url = new URL(req.url);
  const vendorId = (url.searchParams.get("vendorId") || "").trim().slice(0, 64);
  if (!vendorId) return NextResponse.json({ ok: false, error: "Missing store." }, { status: 400 });
  const exclude = new Set(
    (url.searchParams.get("exclude") || "")
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean)
      .slice(0, 80),
  );
  const cartHasAlcohol = url.searchParams.get("liquor") === "1";
  const candidates = await storeAddOnCandidates(vendorId).catch(() => []);
  const items = pickSuggestions(candidates, { exclude, cartHasAlcohol, limit: 8 });
  return NextResponse.json(
    { ok: true, items },
    { headers: { "Cache-Control": "private, max-age=60" } },
  );
}
