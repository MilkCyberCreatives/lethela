import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import Footer from "@/components/Footer";
import MainHeader from "@/components/MainHeader";
import StructuredData from "@/components/StructuredData";
import { buildPageMetadata } from "@/lib/seo";
import { absoluteUrl } from "@/lib/site";
import { VENDOR_GUIDE_PDF, vendorGuide } from "@/lib/vendor-guide";

export const metadata: Metadata = buildPageMetadata({
  title: "Vendor onboarding guide",
  description:
    "Everything a store needs to start selling on Lethela: the steps to go live, what to have ready, how orders work and how payouts are paid.",
  path: "/vendors/guide",
});

export default function VendorGuidePage() {
  const schema = {
    "@context": "https://schema.org",
    "@type": "HowTo",
    name: "How to start selling on Lethela",
    description: vendorGuide.intro,
    step: vendorGuide.steps.map((step, index) => ({
      "@type": "HowToStep",
      position: index + 1,
      name: step.title,
      text: step.text,
      url: `${absoluteUrl("/vendors/guide")}#step-${index + 1}`,
    })),
  };

  return (
    <main className="min-h-screen bg-lethela-secondary text-white">
      <StructuredData data={schema} />
      <MainHeader />

      <section className="border-b border-white/10">
        <div className="container py-10 md:py-16">
          <p className="text-xs uppercase tracking-[0.16em] text-lethela-primary-bright">
            Vendor onboarding guide
          </p>
          <h1 className="mt-3 max-w-3xl text-3xl font-bold md:text-5xl">
            Welcome to Lethela. Let&apos;s get your store online.
          </h1>
          <p className="mt-4 max-w-2xl leading-7 text-white/70">{vendorGuide.intro}</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link
              href="/vendors/register"
              className="press inline-flex min-h-11 items-center rounded-full bg-lethela-primary px-5 text-sm font-semibold text-white hover:opacity-95"
            >
              Create your vendor account
            </Link>
            <a
              href={VENDOR_GUIDE_PDF}
              download
              className="press inline-flex min-h-11 items-center gap-2 rounded-full border border-white/20 px-5 text-sm font-semibold text-white hover:bg-white/10"
            >
              <Download className="h-4 w-4" aria-hidden />
              Download the guide (PDF, 2 pages)
            </a>
          </div>
        </div>
      </section>

      <section className="container py-10 md:py-14">
        <h2 className="text-2xl font-bold">How you earn with Lethela</h2>
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {vendorGuide.terms.map((term) => (
            <div key={term.title} className="rounded-2xl border border-white/10 bg-white/5 p-5">
              <p className="text-xl font-bold text-lethela-primary-bright">{term.title}</p>
              <p className="mt-2 text-sm leading-6 text-white/70">{term.text}</p>
            </div>
          ))}
        </div>
        <p className="mt-4 rounded-xl border-l-4 border-lethela-primary bg-white/5 p-4 text-sm text-white/75">
          {vendorGuide.serviceFeeNote}
        </p>
      </section>

      <section className="container pb-10 md:pb-14">
        <h2 className="text-2xl font-bold">Go live in five steps</h2>
        <ol className="mt-5 grid gap-3">
          {vendorGuide.steps.map((step, index) => (
            <li
              key={step.title}
              id={`step-${index + 1}`}
              className="flex gap-4 rounded-2xl border border-white/10 bg-white/5 p-5"
            >
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-lethela-primary font-bold">
                {index + 1}
              </span>
              <div>
                <h3 className="font-semibold">{step.title}</h3>
                <p className="mt-1 text-sm leading-6 text-white/70">{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="container pb-10 md:pb-14">
        <h2 className="text-2xl font-bold">What to have ready</h2>
        <div className="mt-5 overflow-hidden rounded-2xl border border-white/10">
          <table className="w-full text-left text-sm">
            <thead className="bg-white/10 text-xs uppercase tracking-wide text-white/70">
              <tr>
                <th className="px-4 py-3">Item</th>
                <th className="px-4 py-3">Who needs it</th>
                <th className="hidden px-4 py-3 md:table-cell">Why it matters</th>
              </tr>
            </thead>
            <tbody>
              {vendorGuide.checklist.map((row) => (
                <tr key={row.item} className="border-t border-white/10 align-top">
                  <td className="px-4 py-3 font-semibold">
                    {row.item}
                    <span className="mt-1 block font-normal text-white/60 md:hidden">
                      {row.why}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${row.everyone ? "bg-white/10 text-white" : "bg-lethela-primary/25 text-lethela-primary-bright"}`}
                    >
                      {row.who}
                    </span>
                  </td>
                  <td className="hidden px-4 py-3 text-white/70 md:table-cell">{row.why}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="container pb-10 md:pb-14">
        <h2 className="text-2xl font-bold">How every order works</h2>
        <ol className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {vendorGuide.orderFlow.map((step, index) => (
            <li key={step.title} className="rounded-2xl border border-white/10 bg-white/5 p-5">
              <p className="text-xs font-bold tracking-[0.14em] text-lethela-primary-bright">
                {String(index + 1).padStart(2, "0")}
              </p>
              <h3 className="mt-1 font-semibold">{step.title}</h3>
              <p className="mt-1 text-sm leading-6 text-white/70">{step.text}</p>
            </li>
          ))}
        </ol>
        <p className="mt-4 rounded-xl border-l-4 border-lethela-primary bg-white/5 p-4 text-sm text-white/75">
          {vendorGuide.payouts}
        </p>
      </section>

      <section className="container grid gap-8 pb-10 md:grid-cols-2 md:pb-14">
        {[vendorGuide.standards, vendorGuide.alcohol, vendorGuide.photos, vendorGuide.tips].map(
          (block) => (
            <div key={block.title}>
              <h2 className="text-xl font-bold">{block.title}</h2>
              <ul className="mt-3 grid gap-2 text-sm text-white/75">
                {block.points.map((point) => (
                  <li key={point} className="flex gap-3">
                    <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-lethela-primary" />
                    {point}
                  </li>
                ))}
              </ul>
            </div>
          ),
        )}
      </section>

      <section className="container pb-14">
        <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-white/10 bg-white/5 p-6 md:flex-row md:items-center">
          <div>
            <h2 className="text-xl font-bold">Ready to start?</h2>
            <p className="mt-1 text-sm text-white/70">
              Questions? WhatsApp us on {vendorGuide.whatsapp} or email {vendorGuide.email}.
            </p>
          </div>
          <Link
            href="/vendors/register"
            className="press inline-flex min-h-11 items-center rounded-full bg-lethela-primary px-5 text-sm font-semibold text-white hover:opacity-95"
          >
            Create your vendor account
          </Link>
        </div>
      </section>

      <Footer />
    </main>
  );
}
