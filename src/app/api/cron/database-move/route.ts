import { NextResponse } from "next/server";
import { DATABASE_HOME, supabaseRuntimeUrl, supabaseSessionUrl } from "@/lib/database-home";
import { retireDepartedStores } from "@/lib/departed-store-retirement";
import { databaseAnswers, moveDatabase } from "@/server/database-move";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const answer = (status: string, code = 200) =>
  NextResponse.json({ status }, { status: code, headers: { "cache-control": "no-store" } });

// Before the switch: does the live project reach the new database on both connections? Reads nothing.
async function tryNewDatabase() {
  try {
    const urls = [supabaseRuntimeUrl(), supabaseSessionUrl()];
    if (urls.some((url) => !url)) return "not-switched-on, new database not connected";
    const answers = await Promise.all(urls.map((url) => databaseAnswers(String(url))));
    return answers.every(Boolean)
      ? "not-switched-on, new database answers"
      : "not-switched-on, new database does not answer";
  } catch {
    return "not-switched-on, more than one new database connected";
  }
}

// Fills the new database from the old one, once (docs/DATABASE_MOVE.md). Safe without a secret: it
// copies nothing until DATABASE_HOME is switched, only ever copies old to new, refuses a database that
// already holds accounts, and says nothing about the data.
export async function GET() {
  if (String(DATABASE_HOME) !== "supabase") return answer(await tryNewDatabase());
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
