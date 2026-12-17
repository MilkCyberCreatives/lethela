import { prisma } from "@/lib/db";
import { claimOrderNotification } from "@/lib/order-notifications";

const WHATSAPP_ERROR_ID = "whatsapp:error";

/**
 * Why Twilio refused a WhatsApp message, without phone numbers or email addresses, for the live
 * site check. Twilio answers with JSON such as {"code":63007,"message":"...","status":400}.
 */
export function describeWhatsAppError(raw: string) {
  let text = raw;
  try {
    const parsed = JSON.parse(raw) as { code?: unknown; message?: unknown };
    if (parsed && (parsed.code || parsed.message)) {
      text = [parsed.code ? `Twilio ${parsed.code}` : "", String(parsed.message ?? "")]
        .filter(Boolean)
        .join(": ");
    }
  } catch {
    // Not JSON: keep the text as it is.
  }
  return text
    .replace(/[^\s@"'<>]+@[^\s@"'<>]+/g, "[address]")
    .replace(/(?:whatsapp:)?\+?\d[\d\s-]{6,}\d/g, "[number]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
}

/** One row per distinct reason per hour, so a failing setting shows without flooding the log. */
export async function recordWhatsAppError(raw: string) {
  const hour = new Date().toISOString().slice(0, 13);
  await claimOrderNotification(WHATSAPP_ERROR_ID, describeWhatsAppError(raw) || "unknown", hour);
}

export async function loadLastWhatsAppError() {
  const row = await prisma.appOrderNotificationLog
    .findFirst({
      where: { orderId: WHATSAPP_ERROR_ID },
      orderBy: { createdAt: "desc" },
      select: { event: true, createdAt: true },
    })
    .catch(() => null);
  return row ? { reason: row.event, at: new Date(row.createdAt).toISOString() } : null;
}
