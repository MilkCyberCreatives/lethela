import { NextResponse } from "next/server";
import { DATABASE_HOME, supabaseSessionUrl } from "@/lib/database-home";
import { retireDepartedStores } from "@/lib/departed-store-retirement";
import { moveDatabase } from "@/server/database-move";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const answer = (status: string, code = 200) =>
  NextResponse.json({ status }, { status: code, headers: { "cache-control": "no-store" } });

// Fills the new database from the old one, once (docs/DATABASE_MOVE.md). Safe without a secret: it
// does nothing until DATABASE_HOME is switched, only ever copies old to new, refuses a database that
// already holds accounts, and says nothing about the data.
export async function GET() {
  if (String(DATABASE_HOME) !== "supabase") return answer("not-switched-on");
  const source = process.env.DATABASE_URL?.trim();
  const target = supabaseSessionUrl();
  if (!source || !target) return answer("not-connected", 503);
  try {
    const result = await moveDatabase(source, target);
    // A store that left Lethela stays hidden from the first moment. Sends nothing.
    if (result.status === "moved") {
      await retireDepartedStores().catch((error) =>
        console.error("A departed store could not be hidden after the move.", error),
      );
      console.info("[database-move]", { tables: result.tables, rows: result.rows });
    }
    return answer(result.status);
  } catch (error) {
    console.error("[database-move] failed, nothing was kept", error);
    return answer("failed", 503);
  }
}
