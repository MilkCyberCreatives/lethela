"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  DetailRow,
  EmptyState,
  Panel,
  StatusBadge,
  dashButton,
  dashField,
} from "@/components/dashboard/kit/ui";
import type { AdminErrand } from "@/lib/errand-orders";
import { ERRAND_MONEY_METHODS, ERRAND_STAGES, errandTrackingStatus } from "@/lib/errands";
import { formatZAR } from "@/lib/format";

type Action = Record<string, string> & { action: string; ref: string };

/** Admin > Operations: send riders their shopping money, and settle what comes back. */
export default function AdminErrands({ refreshOn }: { refreshOn: unknown }) {
  const [errands, setErrands] = useState<AdminErrand[]>([]);
  const [saving, setSaving] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    const response = await fetch("/api/admin/errands", { cache: "no-store" }).catch(() => null);
    const json = await response?.json().catch(() => null);
    // Keep the last list when a check fails.
    if (json?.ok) setErrands(json.errands);
  }, []);

  // The page already refreshes its orders on a timer; this list follows it.
  useEffect(() => {
    void load();
  }, [load, refreshOn]);

  async function run(input: Action) {
    setSaving(input.ref);
    setMessage(null);
    try {
      const response = await fetch("/api/admin/errands", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(input),
      });
      const json = await response.json().catch(() => ({}));
      setMessage(response.ok && json.ok ? "Saved." : json.error || "Could not save. Try again.");
    } catch {
      setMessage("Could not save. Check your connection and try again.");
    } finally {
      setSaving(null);
      await load();
    }
  }

  return (
    <Panel
      title="Buy for me"
      description="Pay the rider before they shop, then return what was not spent."
      action={
        <Link href="/buy-for-me" className={dashButton.link}>
          Customer page
        </Link>
      }
      padded={errands.length === 0}
    >
      {message ? (
        <p role="status" className="px-4 pt-4 text-sm text-slate-700 sm:px-5">
          {message}
        </p>
      ) : null}
      {errands.length === 0 ? (
        <EmptyState compact title="No requests open" text="Paid requests show here." />
      ) : (
        <ul className="divide-y divide-slate-100">
          {errands.map((errand) => (
            <ErrandRow
              key={errand.ref}
              errand={errand}
              busy={saving !== null}
              onRun={(input) => void run(input)}
            />
          ))}
        </ul>
      )}
    </Panel>
  );
}

function ErrandRow({
  errand,
  busy,
  onRun,
}: {
  errand: AdminErrand;
  busy: boolean;
  onRun: (input: Action) => void;
}) {
  const [method, setMethod] = useState<string>("BANK");
  const [moneyReference, setMoneyReference] = useState("");
  const [refundReference, setRefundReference] = useState("");
  const stage = ERRAND_STAGES[errandTrackingStatus(errand.status)];
  const waitingForMoney = errand.needsMoney || errand.refundCents > 0;

  return (
    <li className="grid gap-4 px-4 py-4 sm:px-5 lg:grid-cols-2">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-semibold text-slate-900">{errand.ref}</p>
          <StatusBadge tone={waitingForMoney ? "warning" : "neutral"}>
            {errand.needsMoney ? "Send shopping money" : (stage?.label ?? errand.status)}
          </StatusBadge>
        </div>
        <p className="mt-1 text-sm text-slate-700">
          {errand.shopName}, {errand.shopArea}
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600">
          {errand.lines.map((line, index) => (
            <li key={`${line}-${index}`}>{line}</li>
          ))}
        </ul>
      </div>
      <div className="min-w-0">
        <DetailRow
          label="Customer"
          value={`${errand.customerName || "Guest"} · ${errand.customerPhone}`}
        />
        <DetailRow
          label="Rider"
          value={errand.riderName ? `${errand.riderName} · ${errand.riderPhone || ""}` : "None yet"}
        />
        <DetailRow label="Spend up to" value={formatZAR(errand.budgetCents)} />
        {errand.money ? (
          <DetailRow
            label="Money sent"
            value={`${formatZAR(errand.money.amountCents)} · ${errand.money.reference}`}
          />
        ) : null}
        {errand.spentCents !== null ? (
          <DetailRow
            label="Slip"
            value={
              <a
                href={errand.slipUrl ?? undefined}
                target="_blank"
                rel="noreferrer"
                className="underline"
              >
                {formatZAR(errand.spentCents)}
              </a>
            }
          />
        ) : null}

        {errand.needsMoney ? (
          <form
            className="mt-3 grid gap-3 sm:grid-cols-2"
            onSubmit={(event) => {
              event.preventDefault();
              onRun({ action: "money-sent", ref: errand.ref, method, reference: moneyReference });
            }}
          >
            <label className="grid gap-1.5">
              <span className={dashField.label}>How you paid the rider</span>
              <select
                className={dashField.input}
                value={method}
                onChange={(event) => setMethod(event.target.value)}
              >
                {Object.entries(ERRAND_MONEY_METHODS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1.5">
              <span className={dashField.label}>Payment reference</span>
              <input
                className={dashField.input}
                required
                minLength={3}
                maxLength={120}
                value={moneyReference}
                onChange={(event) => setMoneyReference(event.target.value)}
              />
            </label>
            <button
              type="submit"
              disabled={busy}
              className={`${dashButton.primary} min-h-11 sm:col-span-2`}
            >
              I sent {formatZAR(errand.budgetCents)} to the rider
            </button>
          </form>
        ) : null}

        {errand.refundCents > 0 ? (
          <form
            className="mt-3 grid gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              onRun({ action: "refund-paid", ref: errand.ref, reference: refundReference });
            }}
          >
            <label className="grid gap-1.5">
              <span className={dashField.label}>
                Refund {formatZAR(errand.refundCents)} to the customer, then add the reference
              </span>
              <input
                className={dashField.input}
                required
                minLength={3}
                maxLength={120}
                value={refundReference}
                onChange={(event) => setRefundReference(event.target.value)}
              />
            </label>
            <button type="submit" disabled={busy} className={`${dashButton.primary} min-h-11`}>
              Refund paid
            </button>
          </form>
        ) : null}

        {errand.riderHoldsCents > 0 && errand.status !== "RIDER_ASSIGNED" ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => onRun({ action: "money-returned", ref: errand.ref })}
            className={`${dashButton.secondary} mt-3 min-h-11 w-full`}
          >
            Rider gave back {formatZAR(errand.riderHoldsCents)}
          </button>
        ) : null}
        {errand.riderHoldsCents > 0 && errand.status === "RIDER_ASSIGNED" ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => onRun({ action: "money-returned", ref: errand.ref })}
            className={`${dashButton.quiet} mt-3 min-h-11 w-full`}
          >
            Rider can&apos;t shop and gave the money back
          </button>
        ) : null}
      </div>
    </li>
  );
}
