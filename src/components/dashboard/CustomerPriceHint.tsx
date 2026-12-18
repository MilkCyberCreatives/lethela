import { customerPriceCents } from "@/lib/pricing";

/** Shows a store what it receives for a price and what customers see on Lethela. */
export default function CustomerPriceHint({ price }: { price: string }) {
  const storeCents = Math.round(Number(price.replace(",", ".") || "0") * 100);
  if (!Number.isFinite(storeCents) || storeCents < 100) return null;
  return (
    <p className="text-xs leading-5 text-slate-500">
      You receive R{(storeCents / 100).toFixed(2)}. Customers see R
      {(customerPriceCents(storeCents) / 100).toFixed(2)}, which includes Lethela&apos;s service.
    </p>
  );
}
