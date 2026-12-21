/**
 * The domain part of a sender such as "Lethela <hello@lethela.co.za>" or "hello@lethela.co.za".
 * Returns "" when no address can be read.
 */
export function senderDomain(from: string | null | undefined) {
  const raw = String(from || "").trim();
  const address = raw.match(/<([^>]+)>/)?.[1] ?? raw;
  const at = address.lastIndexOf("@");
  if (at < 1) return "";
  return address
    .slice(at + 1)
    .trim()
    .toLowerCase()
    .replace(/\.$/, "");
}

export type SenderDomainCheck = {
  domain: string;
  /** True when Resend's DKIM record (resend._domainkey.<domain>) is published. */
  dkimPublished: boolean;
  detail: string;
};

type TxtResolver = (name: string) => Promise<string[][]>;

/**
 * Resend refuses to send from a domain until its DKIM record is published and verified.
 * Looking the record up needs no API key, so it also works with a sending-only key, and it
 * catches the most common cause of reset and notification emails silently not arriving.
 */
export async function checkSenderDomain(
  from: string | null | undefined,
  options: { resolver?: TxtResolver; timeoutMs?: number } = {},
): Promise<SenderDomainCheck> {
  const domain = senderDomain(from);
  if (!domain) {
    return { domain: "", dkimPublished: false, detail: "No sender address configured" };
  }
  if (domain === "resend.dev") {
    return {
      domain,
      dkimPublished: false,
      detail: "resend.dev test sender only delivers to the Resend account owner",
    };
  }

  const resolver = options.resolver ?? (await import("node:dns/promises")).resolveTxt;
  const timeoutMs = options.timeoutMs ?? 3000;
  const name = `resend._domainkey.${domain}`;
  try {
    const records = await Promise.race([
      resolver(name),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("DNS lookup timed out")), timeoutMs),
      ),
    ]);
    const published = records.some((parts) => parts.join("").includes("p="));
    return {
      domain,
      dkimPublished: published,
      detail: published
        ? `DKIM record found for ${domain}`
        : `No Resend DKIM key at ${name}; verify ${domain} in Resend and add its DNS records`,
    };
  } catch (error) {
    const code = (error as { code?: string })?.code;
    return {
      domain,
      dkimPublished: false,
      detail:
        code === "ENOTFOUND" || code === "ENODATA"
          ? `No Resend DKIM record at ${name}; verify ${domain} in Resend and add its DNS records`
          : `Could not check ${name}: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

/**
 * A short, log-safe description of a failed Resend response. Resend answers with JSON such as
 * {"statusCode":403,"name":"validation_error","message":"The lethela.co.za domain is not verified..."}.
 */
export function describeResendFailure(status: number, body: string) {
  let name = "";
  let message = "";
  try {
    const parsed = JSON.parse(body) as { name?: unknown; message?: unknown };
    name = typeof parsed.name === "string" ? parsed.name : "";
    message = typeof parsed.message === "string" ? parsed.message : "";
  } catch {
    message = body;
  }
  return {
    status,
    name: name || "unknown_error",
    message: (message || "Resend rejected the email.").slice(0, 300),
  };
}
