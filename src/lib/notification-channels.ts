import { describeResendFailure, senderDomain } from "@/lib/email-health";
import { withoutDepartedEmails, withoutDepartedPhones } from "@/lib/departed-stores";
import { logError } from "@/lib/logger";

export type EmailMessage = {
  to: string | string[];
  subject: string;
  text: string;
  html?: string;
  from?: string;
  /** Files sent with the email. An image with a content_id shows inside the HTML as cid:<id>. */
  attachments?: EmailAttachment[];
};

export type EmailAttachment = {
  filename: string;
  /** A public URL Resend downloads the file from. */
  path?: string;
  /** The file itself, Base64 encoded. */
  content?: string;
  content_id?: string;
};

export type WhatsAppMessage = {
  to: string | string[];
  body: string;
};

export function settleWithin(task: Promise<unknown>, timeoutMs: number) {
  return Promise.race([
    task.catch(() => undefined),
    new Promise((resolve) => setTimeout(resolve, timeoutMs)),
  ]);
}

export function splitCsv(value?: string | null) {
  return String(value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function escapeHtml(value: string | null | undefined) {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

export function normalizeWhatsAppRecipient(value: string | null | undefined) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  if (raw.toLowerCase().startsWith("whatsapp:")) return raw;
  const digits = raw.replace(/[^\d+]/g, "");
  if (!digits) return "";
  if (digits.startsWith("+")) return `whatsapp:${digits}`;
  // South African local numbers (072 123 4567) need the +27 country code.
  if (digits.startsWith("0")) return `whatsapp:+27${digits.slice(1)}`;
  return `whatsapp:+${digits}`;
}

export function normalizeWhatsAppSender(value?: string | null) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  return raw.toLowerCase().startsWith("whatsapp:") ? raw : `whatsapp:${raw}`;
}

export function notificationEmailFrom() {
  return (
    process.env.ADMIN_NOTIFICATION_EMAIL_FROM?.trim() ||
    process.env.PASSWORD_RESET_EMAIL_FROM?.trim() ||
    ""
  );
}

export function hasResendConfig() {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

export function hasEmailChannel() {
  return Boolean(hasResendConfig() && notificationEmailFrom());
}

/** The admins' WhatsApp numbers for reports and order alerts (ADMIN_NOTIFICATION_WHATSAPP_TO). */
export function adminWhatsAppNumbers() {
  return splitCsv(process.env.ADMIN_NOTIFICATION_WHATSAPP_TO)
    .map(normalizeWhatsAppRecipient)
    .filter(Boolean);
}

export function hasWhatsAppChannel() {
  return Boolean(
    process.env.TWILIO_ACCOUNT_SID?.trim() &&
      process.env.TWILIO_AUTH_TOKEN?.trim() &&
      normalizeWhatsAppSender(process.env.TWILIO_WHATSAPP_FROM),
  );
}

export async function sendEmail(message: EmailMessage) {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = message.from?.trim() || notificationEmailFrom();
  const requested = (Array.isArray(message.to) ? message.to : [message.to])
    .map((item) => item.trim())
    .filter(Boolean);

  if (!apiKey || !from || requested.length === 0) {
    return { delivered: false as const };
  }

  // Every Lethela email passes here, so a store that left Lethela can never get one.
  const allowed = await withoutDepartedEmails(requested);
  if (allowed.length === 0) return { delivered: false as const };
  const to = Array.isArray(message.to) ? allowed : allowed[0];

  // Log failures here, once, because many callers deliberately swallow them so a broken email
  // channel never blocks sign-up, checkout or order updates. Recipients are counted, not logged.
  const logMeta = {
    subject: message.subject,
    fromDomain: senderDomain(from),
    recipients: Array.isArray(to) ? to.length : 1,
  };

  let response: Response;
  try {
    response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to,
        subject: message.subject,
        text: message.text,
        html: message.html,
        ...(message.attachments?.length ? { attachments: message.attachments } : {}),
      }),
    });
  } catch (error) {
    logError("[email] Resend could not be reached.", {
      ...logMeta,
      error: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    const failure = describeResendFailure(response.status, text);
    logError("[email] Resend rejected the email.", { ...logMeta, ...failure });
    throw new Error(`${failure.name}: ${failure.message}`);
  }

  return {
    delivered: true as const,
    recipients: Array.isArray(to) ? to.length : 1,
  };
}

export { sendEmail as sendResendEmail };

export async function sendTwilioWhatsApp(message: WhatsAppMessage) {
  const accountSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const from = normalizeWhatsAppSender(process.env.TWILIO_WHATSAPP_FROM);
  const requested = (Array.isArray(message.to) ? message.to : [message.to])
    .map(normalizeWhatsAppRecipient)
    .filter(Boolean);

  if (!accountSid || !authToken || !from || requested.length === 0) {
    return { delivered: false as const };
  }

  // Stores that left Lethela get no messages. The owner's own alert number always works.
  const adminNumbers = adminWhatsAppNumbers();
  const others = requested.filter((number) => !adminNumbers.includes(number));
  const recipients = [
    ...requested.filter((number) => adminNumbers.includes(number)),
    ...(others.length ? await withoutDepartedPhones(others) : []),
  ];
  if (recipients.length === 0) return { delivered: false as const };

  const auth = Buffer.from(`${accountSid}:${authToken}`).toString("base64");
  await Promise.all(
    recipients.map(async (to) => {
      const response = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`,
        {
          method: "POST",
          headers: {
            Authorization: `Basic ${auth}`,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams({
            To: to,
            From: from,
            Body: message.body,
          }).toString(),
        },
      );

      if (!response.ok) {
        const text = await response.text().catch(() => "");
        // Loaded on demand: whatsapp-errors uses the order notification log, which imports this file.
        await import("@/lib/whatsapp-errors")
          .then(({ recordWhatsAppError }) => recordWhatsAppError(text || `HTTP ${response.status}`))
          .catch(() => undefined);
        throw new Error(text || "Failed to send WhatsApp notification.");
      }
    }),
  );

  return { delivered: true as const, recipients: recipients.length };
}
