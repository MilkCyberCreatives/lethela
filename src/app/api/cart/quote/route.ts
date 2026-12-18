import { NextResponse } from "next/server";
import { z } from "zod";
import { quoteCartLimit } from "@/app/api/cart/limits";
import { quoteStoreItems } from "@/lib/cart-pricing";

const QuoteSchema = z.object({
  vendorId: z.string().trim().min(1).max(64),
  itemIds: z.array(z.string().trim().min(1).max(64)).min(1).max(80),
});

// The cart asks for today's prices, so what it shows always matches what payment charges
// (markup and running specials included).
export async function POST(req: Request) {
  const limited = await quoteCartLimit(req);
  if (limited) return limited;
  const parsed = QuoteSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Invalid cart." }, { status: 400 });
  }
  const quoted = await quoteStoreItems(parsed.data.vendorId, parsed.data.itemIds).catch(() => null);
  if (!quoted) {
    return NextResponse.json({ ok: false, error: "Prices are unavailable." }, { status: 503 });
  }
  return NextResponse.json({
    ok: true,
    items: parsed.data.itemIds.map((itemId) => {
      const item = quoted.get(itemId);
      return item
        ? {
            itemId,
            available: true,
            priceCents: item.priceCents,
            wasPriceCents: item.wasPriceCents,
          }
        : { itemId, available: false };
    }),
  });
}
