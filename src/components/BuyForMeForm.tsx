"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Navigation, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { hasDoorDetails, readCheckoutDetails, saveCheckoutDetails } from "@/lib/checkout-details";
import { checkoutKeyFor, type CheckoutKey } from "@/lib/checkout-key";
import {
  OUTSIDE_AREA_MESSAGE,
  describeDeviceLocation,
  deviceLocationMessage,
  locateDevice,
} from "@/lib/device-location";
import {
  ERRANDS_CLOSED_MESSAGE,
  ERRAND_MAX_CENTS,
  ERRAND_MAX_LINES,
  ERRAND_MIN_CENTS,
  ERRAND_SUBSTITUTIONS,
  errandHoursLabel,
  errandProblem,
  errandsOpenAt,
  type ErrandSubstitution,
} from "@/lib/errands";
import { OWN_SHOP_SHELF } from "@/lib/own-shop-shelf";
import { formatZAR } from "@/lib/format";
import { persistPreferredLocation, readPreferredLocation } from "@/lib/location-preference";
import { canBypassOrderingPause, isOrderingPausedFor } from "@/lib/ordering";

const DRAFT_KEY = "lethela_buy_for_me_draft";
const inputClass =
  "min-h-11 w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm text-black";
const cardClass = "rounded-lg border border-slate-200 p-4";

type Draft = {
  shopName: string;
  shopArea: string;
  lines: Array<{ name: string; qty: string }>;
  budget: string;
  substitution: ErrandSubstitution;
  destinationSuburb: string;
  destination: { lat: number; lng: number } | null;
  customerName: string;
  customerPhone: string;
  standNumber: string;
  streetSection: string;
  landmark: string;
  notes: string;
  tip: string;
};

type TextField = {
  [K in keyof Draft]: Draft[K] extends string ? K : never;
}[keyof Draft];

type Quote = {
  distanceKm: number;
  budgetCents: number;
  serviceFeeCents: number;
  deliveryCents: number;
  riderTipCents: number;
  totalCents: number;
};

const EMPTY: Draft = {
  shopName: "",
  shopArea: "",
  lines: [{ name: "", qty: "1" }],
  budget: "",
  substitution: "CALL",
  destinationSuburb: "",
  destination: null,
  customerName: "",
  customerPhone: "",
  standNumber: "",
  streetSection: "",
  landmark: "",
  notes: "",
  tip: "",
};

const toCents = (rand: string) => Math.round(Number(rand.replace(",", ".") || 0) * 100);

/** What the server needs, from what the customer typed. */
function toRequest(draft: Draft) {
  return {
    shopName: draft.shopName.trim(),
    shopArea: draft.shopArea.trim(),
    lines: draft.lines
      .filter((line) => line.name.trim())
      .map((line) => ({ name: line.name.trim(), qty: Math.max(1, Number(line.qty) || 1) })),
    budgetCents: toCents(draft.budget),
    riderTipCents: toCents(draft.tip),
    substitution: draft.substitution,
    destinationSuburb: draft.destinationSuburb.trim(),
    destinationLat: draft.destination?.lat,
    destinationLng: draft.destination?.lng,
    customerName: draft.customerName.trim(),
    customerPhone: draft.customerPhone.trim(),
    standNumber: draft.standNumber,
    streetSection: draft.streetSection,
    landmark: draft.landmark,
    notes: draft.notes,
  };
}

function firstProblem(draft: Draft): string | null {
  const request = toRequest(draft);
  if (request.shopName.length < 2) return "Tell us which shop to buy from.";
  if (request.shopArea.length < 2) return "Tell us where the shop is.";
  if (!Number.isFinite(request.budgetCents) || !Number.isFinite(request.riderTipCents)) {
    return "Type amounts as numbers, for example 250.";
  }
  const problem = errandProblem(request);
  if (problem) return problem;
  if (request.destinationSuburb.length < 2) return "Tell us where to deliver.";
  if (!hasDoorDetails(request)) {
    return "Add your stand number, street or a landmark so the rider can find you.";
  }
  if (request.customerName.length < 2) return "Please enter your name.";
  if (request.customerPhone.length < 8) return "Please enter a phone number we can call.";
  return null;
}

async function post(url: string, body: unknown) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok || !json?.ok) {
    throw new Error(
      typeof json?.error === "string" ? json.error : "Something went wrong. Please try again.",
    );
  }
  return json;
}

export default function BuyForMeForm({ hours }: { hours: { from: number; to: number } }) {
  const session = useSession();
  const role = (session?.data?.user as { role?: string } | undefined)?.role;
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [openNow, setOpenNow] = useState(true);
  const checkoutKey = useRef<CheckoutKey | null>(null);
  const top = useRef<HTMLDivElement>(null);

  // Bring back the list after a cancelled payment, or the saved delivery details.
  useEffect(() => {
    setOpenNow(errandsOpenAt(new Date(), hours));
    const area = readPreferredLocation();
    const saved = readCheckoutDetails();
    const start: Draft = {
      ...EMPTY,
      destinationSuburb: area?.label || "",
      destination: area?.lat != null && area?.lng != null ? { lat: area.lat, lng: area.lng } : null,
      customerName: saved?.customerName || "",
      customerPhone: saved?.customerPhone || "",
      standNumber: saved?.standNumber || "",
      streetSection: saved?.streetSection || "",
      landmark: saved?.landmark || "",
    };
    try {
      const stored = JSON.parse(window.sessionStorage.getItem(DRAFT_KEY) || "null");
      setDraft(stored ? { ...start, ...stored } : start);
    } catch {
      setDraft(start);
    }
    if (new URLSearchParams(window.location.search).get("payment") === "cancelled") {
      setNotice("The payment was not completed, so nothing was bought. Your list is still here.");
    }
  }, [hours]);

  if (isOrderingPausedFor(role)) {
    return (
      <div className="mt-6 max-w-3xl space-y-4">
        <div
          role="status"
          className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
        >
          {ERRANDS_CLOSED_MESSAGE}
        </div>
        <Shelf />
      </div>
    );
  }

  const canShopNow = openNow || canBypassOrderingPause(role);

  function change(patch: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...patch }));
  }

  function changeLine(index: number, patch: Partial<Draft["lines"][number]>) {
    change({
      lines: draft.lines.map((line, position) =>
        position === index ? { ...line, ...patch } : line,
      ),
    });
  }

  /** Puts a product on the list, or one more of it when it is already there. */
  function pick(name: string) {
    const at = draft.lines.findIndex((line) => line.name.trim() === name);
    if (at >= 0) {
      return changeLine(at, { qty: String(Math.min(99, (Number(draft.lines[at].qty) || 1) + 1)) });
    }
    const filled = draft.lines.filter((line) => line.name.trim());
    if (filled.length >= ERRAND_MAX_LINES) {
      return setError(`One request holds up to ${ERRAND_MAX_LINES} different items.`);
    }
    setError(null);
    change({ lines: [...filled, { name, qty: "1" }] });
  }

  function field(name: TextField, label: string, placeholder: string, more: object = {}) {
    return (
      <Field label={label}>
        <input
          className={inputClass}
          value={draft[name]}
          onChange={(event) => change({ [name]: event.target.value })}
          placeholder={placeholder}
          maxLength={120}
          {...more}
        />
      </Field>
    );
  }

  async function fillMyLocation() {
    setLocating(true);
    setError(null);
    try {
      const located = await locateDevice();
      if (!located.ok) return setError(deviceLocationMessage(located.reason));
      const area = await describeDeviceLocation(located.point);
      if (!area.inServiceArea) return setError(OUTSIDE_AREA_MESSAGE);
      change({ destination: located.point, destinationSuburb: area.label });
      persistPreferredLocation({
        label: area.label,
        suburb: area.suburb || area.label,
        city: area.city,
        ...located.point,
        source: "device",
        accuracyMeters: located.accuracyMeters ?? undefined,
      });
    } finally {
      setLocating(false);
    }
  }

  async function review(event: FormEvent) {
    event.preventDefault();
    setNotice(null);
    const problem = firstProblem(draft);
    setError(problem);
    if (problem) return;
    setBusy(true);
    try {
      setQuote(await post("/api/errands/quote", toRequest(draft)));
      setAgreed(false);
      top.current?.scrollIntoView({ block: "start" });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function pay() {
    if (!quote) return;
    if (!agreed) {
      setError("Tick the box to agree that Lethela buys these items for you.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const request = { ...toRequest(draft), agreed, totalCents: quote.totalCents };
      checkoutKey.current = checkoutKeyFor(checkoutKey.current, request);
      saveCheckoutDetails({
        ...(readCheckoutDetails() ?? { whatsappNumber: "", deliveryNotes: "" }),
        customerName: draft.customerName,
        customerPhone: draft.customerPhone,
        standNumber: draft.standNumber,
        streetSection: draft.streetSection,
        landmark: draft.landmark,
      });
      try {
        window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
      } catch {
        // Blocked storage: paying still works, the list just is not remembered.
      }
      const json = await post("/api/errands/create", {
        ...request,
        checkoutKey: checkoutKey.current.key,
      });
      window.location.href = json.redirectUrl;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Please try again.");
      setBusy(false);
    }
  }

  const problemBox = error ? (
    <p
      role="alert"
      className="rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700"
    >
      {error}
    </p>
  ) : null;

  return (
    <div ref={top} className="mt-6 max-w-3xl scroll-mt-24">
      {notice ? (
        <p role="status" className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          {notice}
        </p>
      ) : null}
      {canShopNow ? null : (
        <p role="status" className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          Our riders shop from {errandHoursLabel(hours)}. Please come back then to pay.
        </p>
      )}

      {quote ? (
        <Review
          draft={draft}
          quote={quote}
          agreed={agreed}
          busy={busy}
          canPay={canShopNow}
          problem={problemBox}
          onAgree={setAgreed}
          onChange={() => {
            setQuote(null);
            setError(null);
          }}
          onPay={() => void pay()}
        />
      ) : (
        <form onSubmit={(event) => void review(event)} className="space-y-4" noValidate>
          <Shelf
            onPick={pick}
            picked={Object.fromEntries(
              draft.lines.map((line) => [line.name.trim(), Number(line.qty) || 1]),
            )}
          />
          <section className={cardClass}>
            <h2 className="text-lg font-bold">Buy for me</h2>
            <p className="mb-3 mt-1 text-sm leading-6 text-slate-600">
              Your list. Type anything else you want, and tell us which shop to buy it from.
            </p>
            <div className="grid gap-3 md:grid-cols-2">
              {field("shopName", "Shop name", "e.g. the supermarket you like")}
              {field("shopArea", "Where is the shop?", "e.g. mall, street or suburb", {
                maxLength: 140,
              })}
            </div>
            <div className="mt-4 space-y-3">
              {draft.lines.map((line, index) => (
                <div key={index} className="grid grid-cols-[1fr_4.5rem_2.75rem] items-end gap-2">
                  <Field label={index === 0 ? "Item, brand and size" : ""}>
                    <input
                      className={inputClass}
                      aria-label={`Item ${index + 1}`}
                      maxLength={140}
                      value={line.name}
                      onChange={(event) => changeLine(index, { name: event.target.value })}
                      placeholder="e.g. Brown bread 700g"
                    />
                  </Field>
                  <Field label={index === 0 ? "How many" : ""}>
                    <input
                      className={inputClass}
                      aria-label={`How many of item ${index + 1}`}
                      inputMode="numeric"
                      maxLength={2}
                      value={line.qty}
                      onChange={(event) =>
                        changeLine(index, { qty: event.target.value.replace(/\D/g, "") })
                      }
                    />
                  </Field>
                  <button
                    type="button"
                    aria-label={`Remove item ${index + 1}`}
                    disabled={draft.lines.length === 1}
                    onClick={() =>
                      change({ lines: draft.lines.filter((_, position) => position !== index) })
                    }
                    className="grid h-11 w-11 place-items-center rounded border border-slate-300 text-slate-700 disabled:opacity-40"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ))}
              {draft.lines.length < ERRAND_MAX_LINES ? (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 border-slate-300 text-slate-900"
                  onClick={() => change({ lines: [...draft.lines, { name: "", qty: "1" }] })}
                >
                  <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
                  Add another item
                </Button>
              ) : null}
            </div>
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              <Field
                label="The most we may spend at the shop (rand)"
                hint={`From R${ERRAND_MIN_CENTS / 100} to R${ERRAND_MAX_CENTS / 100}. You get back what we don't spend.`}
              >
                <input
                  className={inputClass}
                  inputMode="decimal"
                  maxLength={8}
                  value={draft.budget}
                  onChange={(event) => change({ budget: event.target.value })}
                  placeholder="e.g. 250"
                />
              </Field>
              <Field label="If something is sold out">
                <select
                  className={inputClass}
                  value={draft.substitution}
                  onChange={(event) =>
                    change({ substitution: event.target.value as ErrandSubstitution })
                  }
                >
                  {Object.entries(ERRAND_SUBSTITUTIONS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          </section>

          <section className={cardClass}>
            <h2 className="mb-3 text-lg font-bold">Where must we bring it?</h2>
            <div className="grid items-end gap-2 sm:grid-cols-[1fr_auto]">
              <Field label="Delivery suburb or area">
                <input
                  className={inputClass}
                  maxLength={140}
                  value={draft.destinationSuburb}
                  onChange={(event) =>
                    change({ destinationSuburb: event.target.value, destination: null })
                  }
                  placeholder="Klipfontein View, Midrand"
                  autoComplete="address-level2"
                />
              </Field>
              <Button
                type="button"
                variant="outline"
                className="min-h-11 border-slate-300 text-slate-900"
                onClick={() => void fillMyLocation()}
                disabled={locating}
              >
                <Navigation className="mr-2 h-4 w-4" aria-hidden="true" />
                {locating ? "Locating..." : "Use my location"}
              </Button>
            </div>
            <div className="mt-3 grid gap-3 md:grid-cols-3">
              {field("standNumber", "Stand or house number", "e.g. Stand 45", {
                autoComplete: "address-line1",
              })}
              {field("streetSection", "Street, extension or section", "e.g. Ext 2", {
                autoComplete: "address-line2",
              })}
              {field("landmark", "Nearby landmark", "e.g. Blue gate by the tuck shop", {
                maxLength: 180,
              })}
            </div>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              {field("customerName", "Your name", "Your full name", { autoComplete: "name" })}
              {field("customerPhone", "Phone number", "072...", {
                maxLength: 40,
                autoComplete: "tel",
                inputMode: "tel",
              })}
              {field("notes", "Note for the rider (optional)", "Directions or how to choose", {
                maxLength: 500,
              })}
              {field("tip", "Rider tip in rand (optional)", "The rider keeps all of it", {
                inputMode: "decimal",
                maxLength: 7,
              })}
            </div>
          </section>

          {problemBox}
          <Button
            type="submit"
            disabled={busy}
            className="min-h-12 w-full bg-lethela-primary text-white"
          >
            {busy ? "Working out the total..." : "See the total"}
          </Button>
        </form>
      )}
    </div>
  );
}

function Review({
  draft,
  quote,
  agreed,
  busy,
  canPay,
  problem,
  onAgree,
  onChange,
  onPay,
}: {
  draft: Draft;
  quote: Quote;
  agreed: boolean;
  busy: boolean;
  canPay: boolean;
  problem: ReactNode;
  onAgree: (agreed: boolean) => void;
  onChange: () => void;
  onPay: () => void;
}) {
  const request = toRequest(draft);
  const amounts = [
    { label: "Shopping money (the most we spend)", cents: quote.budgetCents },
    { label: "Lethela service fee", cents: quote.serviceFeeCents },
    {
      label: quote.distanceKm >= 0.1 ? `Delivery (${quote.distanceKm.toFixed(1)} km)` : "Delivery",
      cents: quote.deliveryCents,
    },
    ...(quote.riderTipCents ? [{ label: "Rider tip", cents: quote.riderTipCents }] : []),
  ];
  return (
    <section aria-label="Check your request" className="space-y-4">
      <div className={cardClass}>
        <h2 className="text-lg font-bold">Check your request</h2>
        <p className="mt-2 text-sm text-slate-700">
          Buy at <strong>{request.shopName}</strong>, {request.shopArea}
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
          {request.lines.map((line, index) => (
            <li key={index}>
              {line.qty} x {line.name}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-sm text-slate-700">
          If something is sold out: {ERRAND_SUBSTITUTIONS[request.substitution]}
        </p>
        <p className="mt-2 text-sm text-slate-700">
          Deliver to{" "}
          {[request.standNumber, request.streetSection, request.landmark, request.destinationSuburb]
            .filter(Boolean)
            .join(", ")}{" "}
          for {request.customerName}, {request.customerPhone}
        </p>
        <button
          type="button"
          onClick={onChange}
          className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-lethela-primary underline underline-offset-4"
        >
          Change something
        </button>
      </div>

      <dl className={`${cardClass} space-y-2 text-sm`}>
        {amounts.map((amount) => (
          <div key={amount.label} className="flex justify-between gap-4">
            <dt>{amount.label}</dt>
            <dd>{formatZAR(amount.cents)}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-4 border-t border-slate-200 pt-2 text-base font-bold">
          <dt>You pay now</dt>
          <dd>{formatZAR(quote.totalCents)}</dd>
        </div>
        <p className="pt-1 text-slate-600">
          If the slip is less than {formatZAR(quote.budgetCents)}, we pay you back the difference
          and the service fee on it.
        </p>
      </dl>

      <label className="flex items-start gap-3 text-sm leading-6 text-slate-700">
        <input
          type="checkbox"
          className="mt-1 h-5 w-5 shrink-0"
          checked={agreed}
          onChange={(event) => onAgree(event.target.checked)}
        />
        <span>
          I ask Lethela to buy these items for me with the money I pay now. I agree to the{" "}
          <Link href="/terms" target="_blank" className="underline">
            terms
          </Link>{" "}
          and the{" "}
          <Link href="/refund-policy" target="_blank" className="underline">
            refund policy
          </Link>
          .
        </span>
      </label>

      {problem}
      <Button
        type="button"
        disabled={busy || !canPay}
        onClick={onPay}
        className="min-h-12 w-full bg-lethela-primary text-white"
      >
        {busy ? "Opening Ozow..." : `Pay ${formatZAR(quote.totalCents)} with Ozow`}
      </Button>
    </section>
  );
}

/**
 * Lethela Corner's products. Tapping one puts it on the list below. Without `onPick` the
 * products are only shown, for when the shop is closed.
 */
function Shelf({
  onPick,
  picked = {},
}: {
  onPick?: (name: string) => void;
  picked?: Record<string, number>;
}) {
  return (
    <section className={cardClass} aria-labelledby="shelf-title">
      <h2 id="shelf-title" className="text-lg font-bold">
        Products
      </h2>
      <p className="mt-1 text-sm leading-6 text-slate-600">
        {onPick ? "Tap what you need and it goes on your list. " : ""}
        You pay the price on the shop&apos;s till slip, never more than the limit you set.
      </p>
      {OWN_SHOP_SHELF.map((group) => (
        <div key={group.title} className="mt-4">
          <h3 className="text-sm font-semibold text-slate-900">{group.title}</h3>
          <ul className="mt-2 flex flex-wrap gap-2">
            {group.items.map((name) => (
              <li key={name}>
                {onPick ? (
                  <button
                    type="button"
                    aria-label={`Add ${name}`}
                    onClick={() => onPick(name)}
                    className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm ${
                      picked[name]
                        ? "border-lethela-primary bg-lethela-primary/10 font-semibold text-slate-900"
                        : "border-slate-300 text-slate-800"
                    }`}
                  >
                    {name}
                    {picked[name] ? (
                      <span aria-hidden="true">x {picked[name]}</span>
                    ) : (
                      <Plus className="h-4 w-4 text-slate-500" aria-hidden="true" />
                    )}
                  </button>
                ) : (
                  <span className="inline-flex min-h-9 items-center rounded-full border border-slate-200 px-3 text-sm text-slate-700">
                    {name}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block min-w-0">
      {label ? <span className="mb-1 block text-xs text-slate-600">{label}</span> : null}
      {children}
      {hint ? <span className="mt-1 block text-xs text-slate-600">{hint}</span> : null}
    </label>
  );
}
