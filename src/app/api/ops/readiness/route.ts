import { NextResponse } from "next/server";
import { retireDepartedStores } from "@/lib/departed-store-retirement";
import { getOperatingSummary } from "@/lib/profile-nudges";

export const dynamic = "force-dynamic";

// Public and harmless: counts only (no names, emails or phone numbers) of stores that can take
// orders, riders that can deliver, and what unfinished profiles are missing. The live site check
// prints it so progress towards real orders is visible without signing in to /admin.
export async function GET() {
  try {
    // The live site check calls this after every deploy, so a store that left Lethela is hidden
    // straight away instead of at the next sweep. Runs once per store and sends nothing.
    await retireDepartedStores().catch((error) =>
      console.error("A departed store could not be hidden.", error),
    );
    const summary = await getOperatingSummary();
    return NextResponse.json(
      { ok: true, ...summary },
      { headers: { "cache-control": "public, s-maxage=300, stale-while-revalidate=60" } },
    );
  } catch {
    return NextResponse.json(
      { ok: false },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }
}
