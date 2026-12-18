import { formatZAR } from "@/lib/format";

/** A price, with the usual price crossed out when a special is running. */
export default function PriceTag({
  priceCents,
  wasPriceCents,
  className = "",
}: {
  priceCents: number;
  wasPriceCents?: number | null;
  className?: string;
}) {
  const onSpecial = typeof wasPriceCents === "number" && wasPriceCents > priceCents;
  return (
    <span className={`inline-flex flex-wrap items-baseline gap-x-1.5 tabular-nums ${className}`}>
      <span className={onSpecial ? "text-lethela-primary-bright" : undefined}>
        {formatZAR(priceCents)}
      </span>
      {onSpecial ? (
        <s className="text-[0.8em] font-normal opacity-55">
          <span className="sr-only">was </span>
          {formatZAR(wasPriceCents)}
        </s>
      ) : null}
    </span>
  );
}

/** "Special" corner badge for product photos. */
export function SpecialBadge({ discountPct }: { discountPct?: number | null }) {
  return (
    <span className="absolute right-2 top-2 rounded-full bg-lethela-primary px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white shadow">
      {discountPct ? `${discountPct}% off` : "Special"}
    </span>
  );
}

/** "12 ×" on a pack's photo, which shows one item, so the photo never reads as a single bottle. */
export function PackBadge({ count, large = false }: { count?: number | null; large?: boolean }) {
  if (!count) return null;
  return (
    <span
      className={`absolute bottom-2 left-2 rounded-lg bg-[#0b1033] font-black text-white shadow-lg ${large ? "px-3 py-1.5 text-lg" : "px-2 py-1 text-xs"}`}
    >
      {count} ×<span className="sr-only"> items in this pack</span>
    </span>
  );
}
