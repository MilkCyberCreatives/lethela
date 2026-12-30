"use client";

import { useState } from "react";
import { Panel, StatusBadge, dashButton, dashField } from "@/components/dashboard/kit/ui";
import { formatSaDateTime } from "@/lib/sa-date";

export type AdminRefund = {
  id: string;
  publicId: string;
  amountCents: number;
  reason: string;
  status: string;
  note: string | null;
  createdAt: string;
};

const CLOSED = ["COMPLETED", "PAID", "REJECTED", "CANCELLED", "CLOSED"];
const RECENT_CLOSED = 5;

export function isOpenRefund(refund: { status: string }) {
  return !CLOSED.includes(refund.status);
}

/** Refunds still to be paid come first, each with a place to record that the money went back. */
export default function AdminRefundCases({
  refunds,
  busy,
  onPaid,
}: {
  refunds: AdminRefund[];
  busy: boolean;
  onPaid: (orderRef: string, reference: string) => void;
}) {
  const open = refunds.filter(isOpenRefund);
  const closed = refunds.filter((refund) => !isOpenRefund(refund)).slice(0, RECENT_CLOSED);
  return (
    <Panel id="refund-cases" title="Refund cases" padded={false} className="scroll-mt-24">
      {refunds.length === 0 ? (
        <p className="px-4 py-4 text-sm text-slate-500 sm:px-5">No refund cases.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {[...open, ...closed].map((refund) => (
            <RefundRow key={refund.id} refund={refund} busy={busy} onPaid={onPaid} />
          ))}
        </ul>
      )}
    </Panel>
  );
}

function RefundRow({
  refund,
  busy,
  onPaid,
}: {
  refund: AdminRefund;
  busy: boolean;
  onPaid: (orderRef: string, reference: string) => void;
}) {
  const [reference, setReference] = useState("");
  const open = isOpenRefund(refund);
  return (
    <li className="px-4 py-3 sm:px-5">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-medium text-slate-900">
          {refund.publicId} · R{(refund.amountCents / 100).toFixed(2)}
        </p>
        <StatusBadge tone={open ? "warning" : "success"}>
          {open ? "Still to pay back" : refund.status === "COMPLETED" ? "Paid back" : "Closed"}
        </StatusBadge>
      </div>
      <p className="mt-0.5 text-sm leading-5 text-slate-600">
        {refund.reason}
        {refund.note ? ` · ${refund.note}` : ""}
      </p>
      <p className="mt-1 text-xs text-slate-500">{formatSaDateTime(refund.createdAt)}</p>
      {open ? (
        <form
          className="mt-2 flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            onPaid(refund.publicId, reference.trim());
          }}
        >
          <label className="grid min-w-0 flex-1 gap-1">
            <span className={dashField.label}>Refund reference</span>
            <input
              className={dashField.input}
              value={reference}
              minLength={3}
              maxLength={120}
              required
              placeholder="From Ozow or your bank"
              onChange={(event) => setReference(event.target.value)}
            />
          </label>
          <button type="submit" className={dashButton.secondary} disabled={busy}>
            Money paid back
          </button>
        </form>
      ) : null}
    </li>
  );
}
