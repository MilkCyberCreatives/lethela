import type { Metadata } from "next";
import MainHeader from "@/components/MainHeader";
import Footer from "@/components/Footer";
import { getOrderWhatsAppPhone } from "@/lib/whatsapp-order";

export const metadata: Metadata = {
  title: { absolute: "About Lethela | Township delivery in Klipfontein View, Midrand" },
  description:
    "Lethela is a South African township delivery platform helping local businesses, spaza shops, food vendors, riders and restaurants sell online and deliver faster. Open in Klipfontein View, Midrand.",
  alternates: {
    canonical: "/about",
  },
};

export default function AboutPage() {
  const whatsappHref = `https://wa.me/${getOrderWhatsAppPhone()}`;
  return (
    <main className="min-h-screen bg-white text-slate-900">
      <MainHeader />

      <section className="text-slate-900">
        <div className="container max-w-3xl py-10 md:py-16">
          <h1 className="text-3xl font-bold leading-tight md:text-4xl">
            About Lethela - <span className="text-lethela-primary">Siyashesha</span>
          </h1>

          <p className="mt-4 text-sm leading-relaxed text-slate-700 md:text-base">
            Lethela is a South African township delivery platform built to help local businesses
            sell online and deliver faster. We connect customers with approved vendors, spaza shops,
            grocery sellers, food businesses, riders and restaurants near them. We are starting in
            Klipfontein View, Midrand, before expanding to more township communities across South
            Africa.
          </p>

          <p className="mt-4 text-sm leading-relaxed text-slate-700 md:text-base">
            The goal is practical: help township customers find nearby businesses they can trust,
            help vendors manage orders without complicated tools, and help local riders earn through
            clear delivery operations.
          </p>

          <p className="mt-4 text-sm leading-relaxed text-slate-700 md:text-base">
            AI supports Lethela quietly behind the scenes for product writing, order management,
            insights and growth suggestions. The customer experience stays simple: approved vendors,
            clear delivery fees, visible operating hours, WhatsApp support and order references.
          </p>

          <div className="mt-8 text-xs text-slate-500">
            Need help or want to partner with us? Message Lethela on WhatsApp:{" "}
            <a className="underline" href={whatsappHref} target="_blank" rel="noreferrer">
              +27 72 390 8919
            </a>
          </div>
        </div>
      </section>

      <section className="surface-section border-t border-slate-200">
        <div className="container max-w-3xl space-y-4 py-10 text-sm text-slate-600">
          <div>
            <div className="mb-1 text-base font-semibold text-slate-900">Vendors</div>
            <div>
              Spaza shops, grocery sellers, home kitchens, kota businesses, restaurants and
              franchise-ready brands can manage products, operating hours, specials, stock status
              and customer-ready product writing in one place.
            </div>
          </div>

          <div>
            <div className="mb-1 text-base font-semibold text-slate-900">Riders</div>
            <div>
              Flexible delivery opportunities, faster onboarding, order references, route context
              and operational support for township-first delivery corridors.
            </div>
          </div>

          <div>
            <div className="mb-1 text-base font-semibold text-slate-900">Customers</div>
            <div>
              Search in plain language, browse category-aware listings, get smarter recommendations,
              see delivery charges before checkout and track orders with less friction.
            </div>
          </div>

          <div>
            <div className="mb-1 text-base font-semibold text-slate-900">
              Responsible operations
            </div>
            <div>
              Lethela operates with POPIA-aware privacy practices, PAIA access guidance,
              consumer-friendly refund handling and careful compliance checks before restricted
              categories are offered publicly.
            </div>
          </div>
        </div>
      </section>

      <Footer />
    </main>
  );
}
