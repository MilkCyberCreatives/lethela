"use client";

import { useState, type FormEvent } from "react";
import { Camera } from "lucide-react";
import { dashButton, dashField } from "@/components/dashboard/kit/ui";
import { formatZAR } from "@/lib/format";

export type RiderErrand = {
  lines: string[];
  budgetCents: number;
  substitution: string;
  money: { method: string; reference: string } | null;
  spentCents: number | null;
  giveBackCents: number;
};

/** Buy for me on the rider dashboard: the list, the money, then the till slip. */
export default function RiderShoppingCard({
  reference,
  errand,
  onDone,
}: {
  reference: string;
  errand: RiderErrand;
  onDone: () => void;
}) {
  const [spent, setSpent] = useState("");
  const [note, setNote] = useState("");
  const [slip, setSlip] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(event: FormEvent) {
    event.preventDefault();
    const spentCents = Math.round(Number(spent.replace(",", ".")) * 100);
    if (!Number.isFinite(spentCents) || spentCents <= 0) {
      setError("Type the total on the till slip.");
      return;
    }
    if (!slip) {
      setError("Take a photo of the till slip first.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const upload = new FormData();
      upload.set("file", slip);
      upload.set("kind", "document");
      const uploaded = await postForJson("/api/upload", { body: upload });
      await postForJson(`/api/riders/me/errands/${encodeURIComponent(reference)}`, {
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ spentCents, slipPath: uploaded.path, note }),
      });
      onDone();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-3 rounded-lg border border-slate-200 p-3 text-sm text-slate-700">
      <p className="font-semibold text-slate-900">
        Shopping list: spend up to {formatZAR(errand.budgetCents)}
      </p>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        {errand.lines.map((line, index) => (
          <li key={`${line}-${index}`}>{line}</li>
        ))}
      </ul>
      <p className="mt-2">If something is sold out: {errand.substitution}</p>

      {errand.spentCents !== null ? (
        <p className="mt-3 rounded-lg bg-emerald-50 p-3 text-emerald-900">
          Slip saved: {formatZAR(errand.spentCents)}.
          {errand.giveBackCents > 0
            ? ` Give ${formatZAR(errand.giveBackCents)} back to Lethela.`
            : ""}{" "}
          Now deliver to the customer.
        </p>
      ) : !errand.money ? (
        <p className="mt-3 rounded-lg bg-amber-50 p-3 text-amber-900">
          Wait for Lethela to send the shopping money. We will message you. Never use your own.
        </p>
      ) : (
        <form onSubmit={(event) => void save(event)} className="mt-3 grid gap-3">
          <p className="rounded-lg bg-emerald-50 p-3 text-emerald-900">
            Shopping money sent: {formatZAR(errand.budgetCents)}, {errand.money.method}, reference{" "}
            {errand.money.reference}. Buy only what is on the list and keep the slip.
          </p>
          <label className="grid gap-1.5">
            <span className={dashField.label}>Total on the till slip (rand)</span>
            <input
              className={dashField.input}
              inputMode="decimal"
              value={spent}
              onChange={(event) => setSpent(event.target.value)}
              placeholder="e.g. 187.50"
            />
          </label>
          <label className="grid gap-1.5">
            <span className={dashField.label}>Photo of the till slip</span>
            <span className={`${dashButton.secondary} min-h-11 cursor-pointer`}>
              <Camera aria-hidden="true" />
              {slip ? "Photo added. Tap to change" : "Take or choose a photo"}
            </span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={(event) => setSlip(event.target.files?.[0] ?? null)}
            />
          </label>
          <label className="grid gap-1.5">
            <span className={dashField.label}>Anything sold out or swapped? (optional)</span>
            <input
              className={dashField.input}
              maxLength={300}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="e.g. No brown bread, bought white"
            />
          </label>
          <button type="submit" disabled={saving} className={`${dashButton.primary} min-h-11`}>
            {saving ? "Saving…" : "Shopping done"}
          </button>
        </form>
      )}
      {error ? (
        <p role="alert" className="mt-3 text-red-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}

async function postForJson(url: string, init: RequestInit) {
  const response = await fetch(url, { method: "POST", ...init });
  const json = await response.json().catch(() => ({}));
  if (!response.ok || !json?.ok) {
    throw new Error(json?.error || "Could not save. Please try again.");
  }
  return json;
}
