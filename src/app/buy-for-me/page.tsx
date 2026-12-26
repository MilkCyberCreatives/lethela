import type { Metadata } from "next";
import { ClipboardList, CreditCard, ReceiptText, ShoppingBasket } from "lucide-react";
import BuyForMeForm from "@/components/BuyForMeForm";
import PageShell from "@/components/PageShell";
import { ERRAND_NOT_ALLOWED, errandHours, errandHoursLabel } from "@/lib/errands";
import { isOrderingPaused } from "@/lib/ordering";
import { buildPageMetadata } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "Buy for me",
  description:
    "Send Lethela to a shop near you. Pay online first, we buy what is on your list, deliver it with the slip and return what we did not spend.",
  path: "/buy-for-me",
  // Search engines should only find it while people can use it.
  noIndex: isOrderingPaused(),
});

const steps = [
  {
    title: "Send your list",
    text: "Name the shop, what you want and the most we may spend.",
    icon: ClipboardList,
  },
  {
    title: "Pay online first",
    text: "You see every amount before you pay.",
    icon: CreditCard,
  },
  {
    title: "We buy it for you",
    text: "A Lethela rider shops with your money, never above your limit.",
    icon: ShoppingBasket,
  },
  {
    title: "Get your slip and change",
    text: "We show you the till slip and pay back what was not spent.",
    icon: ReceiptText,
  },
] as const;

export default function BuyForMePage() {
  return (
    <PageShell>
      <div className="max-w-3xl">
        <h1 className="text-3xl font-bold md:text-4xl">Buy for me</h1>
        <p className="mt-3 text-base leading-7 text-slate-600">
          Need something from a shop that is not on Lethela? Tell us what to buy. We fetch it and
          bring it to your door.
        </p>
      </div>

      <ol className="mt-6 grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map(({ title, text, icon: Icon }) => (
          <li key={title} className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-lethela-primary/12 text-lethela-primary">
              <Icon className="h-5 w-5" aria-hidden="true" />
            </span>
            <span>
              <span className="block text-sm font-semibold text-slate-900">{title}</span>
              <span className="mt-0.5 block text-sm leading-6 text-slate-600">{text}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-sm leading-6 text-slate-600">
        {ERRAND_NOT_ALLOWED} Our riders shop from {errandHoursLabel()}.
      </p>

      <BuyForMeForm hours={errandHours()} />
    </PageShell>
  );
}
