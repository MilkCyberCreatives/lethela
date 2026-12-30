import Link from "next/link";

export default function BuyForMeStrip({ title, text }: { title: string; text: string }) {
  return (
    <section className="container pt-6">
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-slate-50 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-xl font-bold text-slate-900">{title}</h2>
          <p className="mt-1 text-sm leading-6 text-slate-600">{text}</p>
        </div>
        <Link
          href="/buy-for-me"
          className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg bg-lethela-primary px-5 text-sm font-semibold text-white"
        >
          Buy for me
        </Link>
      </div>
    </section>
  );
}
