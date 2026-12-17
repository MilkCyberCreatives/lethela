import { prisma } from "@/lib/db";
import { claimOrderNotification } from "@/lib/order-notifications";

const UPLOAD_ERROR_ID = "upload:error";

/**
 * Why an upload failed, safe to show in the public readiness report: no links, addresses,
 * hostnames, numbers or long tokens, and short.
 */
export function describeUploadError(provider: string, error: unknown) {
  const raw = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  const text = raw
    .replace(/[a-z][a-z0-9+.-]*:\/\/\S+/gi, "[link]")
    .replace(/[^\s@"'<>]+@[^\s@"'<>]+/g, "[address]")
    .replace(/\b[\w-]+(?:\.[\w-]+)+:\d+\b/g, "[host]")
    .replace(/\b[A-Za-z0-9_\-+/=]{24,}\b/g, "[redacted]")
    .replace(/\d{6,}/g, "[number]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
  return `${provider}: ${text || "unknown"}`;
}

/** One row per distinct reason per hour. Never throws: recording must not hide the real error. */
export async function recordUploadError(provider: string, error: unknown) {
  const hour = new Date().toISOString().slice(0, 13);
  await claimOrderNotification(UPLOAD_ERROR_ID, describeUploadError(provider, error), hour).catch(
    () => undefined,
  );
}

export async function loadLastUploadError() {
  const row = await prisma.appOrderNotificationLog
    .findFirst({
      where: { orderId: UPLOAD_ERROR_ID },
      orderBy: { createdAt: "desc" },
      select: { event: true, createdAt: true },
    })
    .catch(() => null);
  return row ? { reason: row.event, at: new Date(row.createdAt).toISOString() } : null;
}
