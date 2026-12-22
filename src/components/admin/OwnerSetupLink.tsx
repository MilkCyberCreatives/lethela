"use client";

import { useState } from "react";
import { Copy, KeyRound, MessageSquare } from "lucide-react";
import { dashButton, dashField } from "@/components/dashboard/kit/ui";

export type SetupLink = { setupUrl: string; whatsappUrl: string | null };

/** The link itself, with buttons to copy it or open it in the admin's own WhatsApp. */
export function SetupLinkActions({ link }: { link: SetupLink }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link.setupUrl);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="space-y-2">
      <input
        className={dashField.input}
        aria-label="Private link for the owner"
        value={link.setupUrl}
        readOnly
        onFocus={(event) => event.target.select()}
      />
      <div className="flex flex-wrap gap-2">
        {link.whatsappUrl ? (
          <a
            className={dashButton.primary}
            href={link.whatsappUrl}
            target="_blank"
            rel="noreferrer"
          >
            <MessageSquare aria-hidden="true" />
            Send on WhatsApp
          </a>
        ) : null}
        <button type="button" className={dashButton.secondary} onClick={() => void copy()}>
          <Copy aria-hidden="true" />
          {copied ? "Copied" : "Copy link"}
        </button>
      </div>
      <p className={dashField.hint}>
        Send this only to the owner. It works once, for 7 days, and lets them choose the password.
      </p>
    </div>
  );
}

/** On a store whose owner has no password yet: makes a fresh private link. */
export default function OwnerSetupLink({ vendorId }: { vendorId: string }) {
  const [link, setLink] = useState<SetupLink | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/admin/vendors/${vendorId}/setup-link`, { method: "POST" });
      const json = await response.json().catch(() => ({}));
      if (!response.ok || !json.ok) throw new Error(json.error || "Could not make the link.");
      setLink({ setupUrl: json.setupUrl, whatsappUrl: json.whatsappUrl });
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : "Could not make the link.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-4 mt-3 sm:mx-5">
      {link ? (
        <SetupLinkActions link={link} />
      ) : (
        <button
          type="button"
          className={dashButton.secondary}
          disabled={busy}
          onClick={() => void create()}
        >
          <KeyRound aria-hidden="true" />
          {busy ? "Making the link…" : "Get password link for the owner"}
        </button>
      )}
      {error ? (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}
