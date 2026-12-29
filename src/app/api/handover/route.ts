import { NextResponse } from "next/server";
import { isSignedRequest, seal } from "../../../../in-house/seal";
import serverKey from "../../../../in-house/server-key.json";
import { answerHandover } from "@/server/handover";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// The one-time move to Lethela's own server. Answers only questions signed by that server, and
// locks every answer so that only it can open them. Reads; never writes. Off until its public key
// is in in-house/server-key.json, and removed after the move.
export async function POST(req: Request) {
  const closed = () => new NextResponse(null, { status: 404 });
  if (!serverKey.sign || process.env.LETHELA_IN_HOUSE === "true") return closed();
  const body = (await req.text()).slice(0, 10_000);
  const { headers } = req;
  let signed = false;
  try {
    signed = isSignedRequest(
      serverKey,
      headers.get("x-lethela-time"),
      body,
      headers.get("x-lethela-signature"),
    );
  } catch {
    // An unreadable signature is a wrong signature.
  }
  if (!signed) return closed();
  try {
    const answer = seal(serverKey, await answerHandover(JSON.parse(body)));
    return new NextResponse(new Uint8Array(answer), {
      headers: { "content-type": "application/octet-stream", "cache-control": "no-store" },
    });
  } catch (error) {
    console.error("[handover]", error instanceof Error ? error.message : "failed");
    return new NextResponse(null, { status: 500 });
  }
}
