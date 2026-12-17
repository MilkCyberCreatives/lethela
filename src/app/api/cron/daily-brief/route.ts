import { NextResponse } from "next/server";
import { sendDailyBrief } from "@/lib/daily-brief";

// "failed" (no channel delivered) and "no-channel" (nothing set up) mean the admins got nothing,
// so the scheduled GitHub run warns instead of showing success.
const reportOk = (status?: string) =>
  status === "sent" || status === "already-sent" || status === "too-early" || status === "off";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Called each morning by .github/workflows/daily-agents.yml. It needs no secret: it only reads
// data, sends the brief to the admins at most once per South African day (from 06:00) and
// returns nothing about the numbers.
export async function GET() {
  const result = await sendDailyBrief().catch((error) => {
    console.error("Daily brief failed.", error);
    return null;
  });
  return NextResponse.json(
    { ok: reportOk(result?.status), status: result?.status || "error" },
    { status: result ? 200 : 500, headers: { "cache-control": "no-store" } },
  );
}
