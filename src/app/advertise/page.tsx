import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays, Eye, MessageCircle, Store } from "lucide-react";
import Footer from "@/components/Footer";
import MainHeader from "@/components/MainHeader";
import { buildWhatsAppSupportLink } from "@/lib/support";

export const metadata: Metadata = {
  title: "Advertise your shop on Lethela",
  description:
    "Book a sponsored spot at the top of the Lethela home page and put your specials in front of every customer.",
  alternates: { canonical: "/advertise" },
};

// Weekly prices are set by the owner in the environment (whole rands). Until they are set, the
// page asks vendors to get a price on WhatsApp rather than showing a made-up number.
function weeklyPrice(name: string) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? `R${value.toLocaleString("en-ZA")} a week` : null;
}

const SPOTS = [
  {
    name: "Main slider",
    price: () => weeklyPrice("NEXT_PUBLIC_HERO_PRICE_MAIN_WEEK"),
    detail:
      "The large card at the top of the home page. It rotates between a few shops, so your special gets the full width in turn.",
  },
  {
    name: "Side tile",
    price: () => weeklyPrice("NEXT_PUBLIC_HERO_PRICE_SIDE_WEEK"),
    detail:
      "One of the two tiles beside the slider. Always on screen while your booking runs. Only two shops at a time.",
  },
];

const STEPS = [
  {
    Icon: MessageCircle,
    title: "Book on WhatsApp",
    text: "Tell us which spot and which weeks you want. We confirm what is free.",
  },
  {
    Icon: CalendarDays,
    title: "Pay and send your picture",
    text: "Pay online. Send one clear photo of your special and a short headline.",
  },
  {
    Icon: Eye,
    title: "You go live",
    text: "Your card shows from the first day you paid for, marked Sponsored, and links to your shop.",
  },
];

export default function AdvertisePage() {
  const bookingLink = buildWhatsAppSupportLink(
    "Hello Lethela, I would like to book a sponsored spot on the home page for my shop.",
  );

  return (
    <main className="min-h-screen bg-white text-slate-900">
      <MainHeader />
      <div className="container max-w-4xl py-10 md:py-14">
        <h1 className="text-3xl font-bold tracking-[-0.02em] md:text-4xl">
          Put your shop at the top of Lethela
        </h1>
        <p className="mt-3 max-w-2xl text-base leading-7 text-slate-600">
          Every customer who opens Lethela sees the top of the home page first. Book a sponsored
          spot there and send them straight to your shop.
        </p>

        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {SPOTS.map((spot) => {
            const price = spot.price();
            return (
              <section key={spot.name} className="rounded-2xl border border-slate-200 p-5">
                <h2 className="text-lg font-bold">{spot.name}</h2>
                <p className="mt-1 text-sm font-semibold text-lethela-primary">
                  {price ?? "Ask us for this week's price"}
                </p>
                <p className="mt-3 text-sm leading-6 text-slate-600">{spot.detail}</p>
              </section>
            );
          })}
        </div>

        <h2 className="mt-10 text-xl font-bold">How booking works</h2>
        <ol className="mt-4 grid gap-4 sm:grid-cols-3">
          {STEPS.map(({ Icon, title, text }) => (
            <li key={title} className="rounded-2xl bg-slate-50 p-5">
              <Icon className="h-5 w-5 text-lethela-primary" aria-hidden="true" />
              <h3 className="mt-3 font-semibold">{title}</h3>
              <p className="mt-1 text-sm leading-6 text-slate-600">{text}</p>
            </li>
          ))}
        </ol>

        <p className="mt-6 text-sm leading-6 text-slate-600">
          Only shops that are live on Lethela can book. Every paid card is labelled Sponsored, so
          customers always know it is an advert.
        </p>

        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <a
            href={bookingLink}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-lethela-primary px-5 text-sm font-semibold text-white hover:bg-lethela-primary/90"
          >
            <MessageCircle className="h-4 w-4" aria-hidden="true" />
            Book a spot on WhatsApp
          </a>
          <Link
            href="/vendors/register"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-slate-300 px-5 text-sm font-semibold text-slate-900 hover:border-slate-400"
          >
            <Store className="h-4 w-4" aria-hidden="true" />
            Not on Lethela yet? Open your shop
          </Link>
        </div>
      </div>
      <Footer />
    </main>
  );
}
