import {
  ArrowRight,
  Beer,
  CheckCircle2,
  Citrus,
  CupSoda,
  IdCard,
  Martini,
  MapPin,
  ShieldCheck,
  ShoppingBag,
  Snowflake,
  Store,
  Truck,
  Wine,
} from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import BringLethelaForm from "@/components/BringLethelaForm";
import CategoryCarousel from "@/components/CategoryCarousel";
import FeedProductTile from "@/components/feed/FeedProductTile";
import { DeliversHereGate, NearbyStoreRail } from "@/components/feed/NearbyFeed";
import TrendingLiquorSlider from "@/components/feed/TrendingLiquorSlider";
import Footer from "@/components/Footer";
import Hero from "@/components/Hero";
import MainHeader from "@/components/MainHeader";
import type { ProductLite } from "@/components/ProductCard";
import StructuredData from "@/components/StructuredData";
import { countLicensedLiquorItems, getHomeProducts, getHomeVendors } from "@/lib/home-data";
import { activeHeroPlacements } from "@/lib/hero-placements";
import { isOrderingPaused } from "@/lib/ordering";
import { MAX_LAUNCH_DELIVERY_DISTANCE_KM } from "@/lib/pricing";
import { getMarketplaceLaunchStatus } from "@/lib/launch-readiness";
import { distinctPhotos } from "@/lib/public-catalog";
import { buildPageMetadata } from "@/lib/seo";
import { absoluteUrl, SITE_NAME, SITE_URL } from "@/lib/site";
import { getStockedCategories } from "@/lib/stocked-categories";

const homeDescription =
  "Lethela is a South African township delivery app. Order kota, chicken, groceries and spaza essentials from local stores, delivered by Lethela riders. Lethela is open in Klipfontein View, Midrand.";

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: "Township food and grocery delivery in Midrand",
    description: homeDescription,
    path: "/",
  }),
  // The root layout's "%s | Lethela" template does not apply to the homepage itself.
  title: { absolute: "Lethela | Township delivery app for kota, food and groceries" },
  keywords: [
    "township delivery app",
    "township delivery South Africa",
    "kasi food delivery",
    "kota delivery near me",
    "spaza shop delivery",
    "grocery delivery in townships",
    "food delivery Midrand",
    "Klipfontein View delivery",
    "sell food online South Africa",
    "delivery rider jobs South Africa",
  ],
};

export const revalidate = 900;

const homeWebPageSchema = {
  "@context": "https://schema.org",
  "@type": "WebPage",
  name: `${SITE_NAME} Home`,
  url: absoluteUrl("/"),
  isPartOf: { "@id": `${SITE_URL}/#website` },
  about: ["Township delivery", "Food delivery", "Grocery delivery", "Spaza shop delivery"],
};

const groceryCategories = new Set(["Groceries", "Drinks", "Snacks"]);
const defaultArea = "Klipfontein View, Midrand";

export default async function HomePage() {
  // Keep the public homepage eligible for ISR and Vercel's edge cache. Hero
  // restores the visitor's saved area in the browser, so reading the same
  // preference through a request-time server API here only made every response
  // private and forced a server round trip.
  const address = defaultArea;
  // Lethela delivers in one pilot zone, so every approved store is listed. Matching the area
  // text here hid approved stores that typed their area differently ("Klipfontein", "Midrand");
  // checkout still refuses addresses outside the delivery distance.
  const [vendors, homeProducts, liquorCount, stockedCategories] = await Promise.all([
    getHomeVendors(null, 6),
    getHomeProducts(null, 36),
    countLicensedLiquorItems(),
    getStockedCategories(),
  ]);
  // The home page shows only products with a photo, so it always looks finished. Store pages
  // still list everything. With too few photos yet, keep every product rather than empty rails.
  const withPhotos = homeProducts.filter((product) => product.image);
  const products = distinctPhotos(withPhotos.length >= 4 ? withPhotos : homeProducts);

  const groceryProducts = products
    .filter((product) => groceryCategories.has(String(product.category)))
    .slice(0, 8);
  const kotaProducts = products.filter((product) => product.category === "Kota").slice(0, 8);
  const chickenProducts = products
    .filter((product) => product.category === "Chicken" || product.category === "Wings")
    .slice(0, 8);
  const featuredProductIds = new Set(
    [...kotaProducts, ...chickenProducts, ...groceryProducts].map((product) => product.id),
  );
  const specialProducts = products.filter((product) => product.wasPriceCents).slice(0, 8);
  const recentProducts = products
    .filter((product) => !featuredProductIds.has(product.id))
    .slice(0, 8);
  // A store is only listed when customers can order from it (an approved product or a published
  // menu item), so one listed store is enough. A store with only a menu has no product rails.
  const hasMarketplaceItems = vendors.length > 0;
  const launchStatus = getMarketplaceLaunchStatus({
    approvedVendorCount: vendors.length,
    publicProductCount: homeProducts.length,
  });

  return (
    <main className="min-h-screen bg-white text-slate-900">
      <StructuredData data={homeWebPageSchema} />
      <MainHeader />

      {/* Owner, 18 Dec 2026: Featured categories must be in view the moment the page opens. The
      hero is a compact app-style header (heading, search, shop window), so the categories follow
      straight after it on the first screen. */}
      <Hero
        initialArea={address}
        launchStatus={launchStatus}
        spotlight={vendors.find((vendor) => vendor.isOpen !== false) ?? vendors[0] ?? null}
        placements={activeHeroPlacements()}
      />
      <section className="container pb-2 pt-4">
        <CategoryCarousel stocked={stockedCategories} />
      </section>

      {/* The feed reads like a delivery app: light, stores first, then swipeable rows of items. */}
      {hasMarketplaceItems ? (
        // The page is cached and the same for everyone; the browser then fits the shop list to
        // the customer's saved location (nearest first, out-of-reach shops left out).
        <DeliversHereGate vendors={vendors} maxKm={MAX_LAUNCH_DELIVERY_DISTANCE_KM}>
          <div className="pb-6">
            <NearbyStoreRail vendors={vendors} maxKm={MAX_LAUNCH_DELIVERY_DISTANCE_KM} />
            {specialProducts.length > 0 ? (
              <ProductRail
                title="On special now"
                subtitle="Limited-time prices from local stores."
                products={specialProducts}
              />
            ) : null}
            <ProductRail
              title="KoTa favourites"
              subtitle="Loaded, local and made the way the kasi loves it."
              products={kotaProducts}
              href="/categories/kota"
            />
            <ProductRail
              title="Chicken that brings everyone together"
              subtitle="Grilled, crispy, saucy and ready for sharing."
              products={chickenProducts}
              href="/categories/chicken"
            />
            <ProductRail
              title="Groceries near you"
              subtitle="Bread, milk, eggs, snacks and daily basics."
              products={groceryProducts}
            />
            <ProductRail title="More local favourites" products={recentProducts} />
          </div>
        </DeliversHereGate>
      ) : null}

      <div className="border-t border-slate-100 pt-4">
        {hasMarketplaceItems ? null : <MarketplaceEmptyState area="Klipfontein View" />}
        {isOrderingPaused() ? null : <BuyForMeStrip />}
        <HowItWorksStrip />
        {liquorCount > 0 ? <LiquorSection itemCount={liquorCount} /> : null}
        <BringLethelaForm />
        <PromoteYourBusiness hasKota={!stockedCategories || stockedCategories.has("Kota")} />
      </div>
      <Footer />
    </main>
  );
}

function ProductRail({
  title,
  subtitle,
  products,
  href = "/search",
}: {
  title: string;
  subtitle?: string;
  products: ProductLite[];
  href?: string;
}) {
  if (products.length === 0) return null;

  return (
    <section className="container border-t border-slate-100 py-6 first:border-t-0">
      <SectionHeader title={title} subtitle={subtitle} href={href} />
      <div className="no-scrollbar -mx-4 grid snap-x snap-mandatory grid-flow-col auto-cols-[44%] gap-3 overflow-x-auto scroll-px-4 px-4 pb-1 sm:auto-cols-[28%] sm:gap-4 md:mx-0 md:scroll-px-0 md:px-0 lg:auto-cols-[calc((100%-4rem)/5)] xl:auto-cols-[calc((100%-5rem)/6)]">
        {products.map((product) => (
          <FeedProductTile key={product.id} product={product} />
        ))}
      </div>
    </section>
  );
}

function SectionHeader({
  title,
  subtitle,
  href,
}: {
  title: string;
  subtitle?: string;
  href: string;
}) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3 sm:gap-4">
      <div className="min-w-0">
        <h2 className="text-xl font-bold leading-tight text-slate-900 sm:text-2xl">{title}</h2>
        {subtitle ? <p className="mt-1 text-sm text-slate-500">{subtitle}</p> : null}
      </div>
      <Link
        href={href}
        className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-slate-100 px-4 text-sm font-semibold text-slate-900 transition hover:bg-slate-200"
      >
        See all
      </Link>
    </div>
  );
}

function MarketplaceEmptyState({ area }: { area: string }) {
  return (
    <section className="container py-10">
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-xl bg-lethela-primary/15 text-lethela-primary">
          <Store className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-xl font-semibold">Stores are adding their menus.</h2>
        <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-slate-600">
          Lethela is open in {area}. Orders are placed and paid online, and a Lethela rider brings
          them to your door. Stores show here as soon as their menu is up.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <Link
            href="/vendors/register"
            className="inline-flex rounded-md border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-900 transition hover:border-lethela-primary hover:text-lethela-primary"
          >
            Join as a vendor
          </Link>
          <Link
            href="/rider"
            className="inline-flex rounded-md border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-900 transition hover:border-lethela-primary hover:text-lethela-primary"
          >
            Join as a rider
          </Link>
        </div>
      </div>
    </section>
  );
}

function BuyForMeStrip() {
  return (
    <section className="container pt-6">
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-slate-50 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-xl font-bold text-slate-900">Your shop is not on Lethela?</h2>
          <p className="mt-1 text-sm leading-6 text-slate-600">
            Send us your list. We buy it for you, bring the slip and return what we did not spend.
          </p>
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

function HowItWorksStrip() {
  const steps = [
    ["Enter your location", MapPin],
    ["Choose a vendor", Store],
    ["Place your order", ShoppingBag],
    ["Track your delivery", Truck],
  ] as const;

  return (
    <section className="container pb-12 pt-8">
      <div className="mb-5 flex items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-2xl font-bold text-slate-900">How Lethela works</h2>
        </div>
        <Link
          href="/how-it-works"
          className="text-sm font-semibold text-slate-600 hover:text-slate-900"
        >
          See every step
        </Link>
      </div>
      <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map(([label, Icon], index) => (
          <div key={label} className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="w-6 shrink-0 text-sm font-bold tabular-nums text-slate-500"
            >
              {String(index + 1).padStart(2, "0")}
            </span>
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-lethela-primary/12 text-lethela-primary">
              {label === "Place your order" ? (
                <CheckCircle2 className="h-5 w-5" />
              ) : (
                <Icon className="h-5 w-5" />
              )}
            </span>
            <span className="text-sm font-medium text-slate-700">{label}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

// Liquor stays off the home page rails. This section shows the drinks people buy most, but only
// after a one-tap 18+ confirmation: the slider fetches drinks once that is given.
function LiquorSection({ itemCount }: { itemCount: number }) {
  const aisles = [
    { label: "Beer", query: "beer", Icon: Beer },
    { label: "Cider", query: "cider", Icon: Citrus },
    { label: "Wine", query: "wine", Icon: Wine },
    { label: "Spirits", query: "spirits", Icon: Martini },
    { label: "Coolers", query: "coolers", Icon: CupSoda },
    { label: "Ice & mixers", query: "mixers", Icon: Snowflake },
  ] as const;
  const shownCount = itemCount >= 100 ? `${Math.floor(itemCount / 50) * 50}+` : String(itemCount);

  return (
    <section className="container pb-12" aria-labelledby="liquor-heading">
      <div className="liquor-panel relative overflow-hidden rounded-2xl border border-lethela-primary/45 p-5 text-white sm:p-8 md:p-10">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-xl">
            <p className="text-sm font-semibold text-white/70">Liquor · 18+</p>
            <h2 id="liquor-heading" className="mt-2 text-3xl font-bold leading-tight md:text-4xl">
              Cold drinks for the weekend,{" "}
              <span className="text-lethela-primary-bright">from a licensed store.</span>
            </h2>
            <p className="mt-3 text-sm leading-7 text-white/75 md:text-base">
              {shownCount} {itemCount === 1 ? "drink" : "drinks"} from licensed stores in your area,
              with ice and mixers in the same order.
            </p>
            <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm text-white/80">
              <li className="flex items-center gap-2">
                <ShieldCheck
                  className="h-4 w-4 shrink-0 text-lethela-primary-bright"
                  aria-hidden="true"
                />
                Licensed stores only
              </li>
              <li className="flex items-center gap-2">
                <IdCard
                  className="h-4 w-4 shrink-0 text-lethela-primary-bright"
                  aria-hidden="true"
                />
                ID checked on delivery
              </li>
            </ul>
          </div>
          <Link
            href="/categories/liquor"
            className="press inline-flex min-h-11 shrink-0 items-center gap-2 self-start rounded-lg bg-lethela-primary px-5 py-3 text-sm font-bold text-white hover:bg-[#9a0017] lg:self-end"
          >
            Shop all liquor <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <nav
          aria-label="Liquor aisles"
          className="no-scrollbar mt-6 flex gap-2 overflow-x-auto pb-1"
        >
          {aisles.map(({ label, query, Icon }) => (
            <Link
              key={label}
              href={`/search?q=${encodeURIComponent(query)}`}
              className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-4 text-sm font-semibold transition hover:border-lethela-primary-bright hover:bg-white/10"
            >
              <Icon className="h-4 w-4 text-lethela-primary-bright" aria-hidden="true" />
              {label}
            </Link>
          ))}
        </nav>

        <div className="mt-6">
          <TrendingLiquorSlider />
        </div>

        <p className="mt-6 border-t border-white/10 pt-4 text-xs text-white/55">
          Not for sale to persons under the age of 18. Drink responsibly.
        </p>
      </div>
    </section>
  );
}

function PromoteYourBusiness({ hasKota }: { hasKota: boolean }) {
  return (
    <section className="container pb-14">
      <div className="relative min-h-[390px] overflow-hidden rounded-2xl border border-lethela-primary/45 bg-slate-950 text-white md:min-h-[430px]">
        <Image
          src="/ads/lethela-house-campaign.webp"
          alt="A Lethela rider delivering a KoTa and chicken order in the community"
          fill
          sizes="(max-width: 768px) 100vw, 1200px"
          className="object-cover object-[68%_center] md:object-center"
        />
        <div className="absolute inset-0 bg-[#050a18]/75" />
        <div className="relative z-10 flex min-h-[390px] max-w-2xl flex-col justify-center p-6 sm:p-9 md:min-h-[430px] md:p-12">
          <p className="text-sm font-semibold text-white/70">Lethela spotlight</p>
          <h2 className="mt-3 max-w-xl text-3xl font-bold leading-tight md:text-4xl">
            The kasi is cooking. We bring it to you.
          </h2>
          <p className="mt-4 max-w-lg text-sm leading-7 text-white/75 md:text-base">
            From a loaded KoTa to crispy chicken, discover local favourites and back the businesses
            that make your neighbourhood move.
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Link
              href={hasKota ? "/categories/kota" : "/#vendors-near-you"}
              className="inline-flex min-h-11 items-center justify-center rounded-lg bg-lethela-primary px-5 py-3 text-sm font-bold text-white"
            >
              {hasKota ? "Find a KoTa near you" : "See shops near you"}
            </Link>
            <Link
              href="/contact?subject=promote"
              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-white/30 bg-black/15 px-5 py-3 text-sm font-semibold text-white"
            >
              Advertise here
            </Link>
          </div>
          <p className="mt-4 text-xs text-white/50">
            This premium space is available to local brands.
          </p>
        </div>
      </div>
    </section>
  );
}
