import Image from "next/image";
import Link from "next/link";
import { ChevronDown, Clock, PackageSearch, Phone } from "lucide-react";
import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import Footer from "@/components/Footer";
import MainHeader from "@/components/MainHeader";
import MenuSectionList from "@/components/MenuSectionList";
import ProductCard from "@/components/ProductCard";
import AgeGate from "@/components/AgeGate";
import { groupIntoAisles } from "@/lib/product-aisles";
import StructuredData from "@/components/StructuredData";
import { SITE_NAME, absoluteUrl } from "@/lib/site";
import { buildPageMetadata } from "@/lib/seo";
import { PUBLIC_DELIVERY_WORDING, PUBLIC_PRICE_WORDING } from "@/lib/pricing";
import { bestSpecialFor, priceWithSpecial } from "@/lib/special-pricing";
import { getActiveSpecials } from "@/lib/specials";
import { getVendorTrustSnapshot } from "@/lib/customer-experience";
import { getVendorBySlug as getVendorProfile } from "@/server/queries";
import { isStoreOpenNow, johannesburgClock } from "@/lib/store-availability";

type PageProps = {
  params: Promise<{ slug: string }>;
};

// Storefront pages are cache-first with a short revalidation window instead of
// re-rendering on every request. Menu, pricing and open/closed status can lag by
// up to two minutes, which is imperceptible for buyers and far faster to serve.
export const revalidate = 120;

// Customers see Lethela's prices everywhere on this page: the store's price, less any running
// special, plus the markup. Payment charges exactly the same.
const getVendorBySlug = cache(async (slug: string) => {
  const vendor = await getVendorProfile(slug);
  if (!vendor) return vendor;
  const specials = await getActiveSpecials([vendor.id]);
  const priced = <T extends { priceCents: number }>(item: T, productId: string | null) => {
    const price = priceWithSpecial(item.priceCents, bestSpecialFor(specials, vendor.id, productId));
    return {
      ...item,
      priceCents: price.priceCents,
      wasPriceCents: price.wasPriceCents,
      discountPct: price.discountPct,
    };
  };
  return {
    ...vendor,
    storeWideSpecial: specials.find((special) => !special.productId) ?? null,
    products: vendor.products.map((product) => priced(product, product.id)),
    sections: vendor.sections.map((section) => ({
      ...section,
      items: section.items.map((item) => priced(item, null)),
    })),
  };
});
const DAY_LABELS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
type OperatingHourView = { day: number; openMin: number; closeMin: number; closed: boolean };

function normalizeCuisine(value: unknown) {
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === "string");
  }

  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value || "[]");
      return Array.isArray(parsed)
        ? parsed.filter((item): item is string => typeof item === "string")
        : [];
    } catch {
      return [];
    }
  }

  return [];
}

function formatMinutes(totalMinutes: number) {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

function getVendorHoursState(
  hours: Array<{ day: number; openMin: number; closeMin: number; closed: boolean }>,
  isActive: boolean,
  temporaryClosed: boolean,
) {
  // Use South African time, matching checkout, so the page never shows "Open now"
  // while checkout says the store is closed (servers run on UTC).
  const now = new Date();
  const todayIndex = johannesburgClock(now).day;
  const today = hours.find((entry) => entry.day === todayIndex) ?? null;

  if (!today) {
    return {
      isOpenNow: false,
      todayLabel: "Trading hours not yet available",
    };
  }

  if (today.closed) {
    return {
      isOpenNow: false,
      todayLabel: "Closed today",
    };
  }

  const isOpenNow = isActive && isStoreOpenNow(hours, { temporaryClosed, now });
  return {
    isOpenNow,
    todayLabel: `${formatMinutes(today.openMin)} - ${formatMinutes(today.closeMin)}`,
  };
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const vendor = await getVendorBySlug(slug);

  if (!vendor) {
    return {
      title: "Vendor not found",
      robots: {
        index: false,
        follow: false,
      },
    };
  }

  const location = [vendor.suburb, vendor.city].filter(Boolean).join(", ");
  const isAlcoholVendor = vendor.products.some((item) => item.isAlcohol);
  const imageUrl = vendor.image || (isAlcoholVendor ? "/vendors/vegan.jpg" : "/vendors/grill.jpg");
  const description = location
    ? `${vendor.name} on ${SITE_NAME}. Order fast delivery in ${location}.`
    : `${vendor.name} on ${SITE_NAME}. Order fast delivery from local favourites.`;

  const metadata = buildPageMetadata({
    title: vendor.name,
    description,
    path: `/vendors/${vendor.slug}`,
    image: imageUrl,
  });

  return {
    ...metadata,
    openGraph: {
      ...metadata.openGraph,
      title: `${vendor.name} | ${SITE_NAME}`,
      url: absoluteUrl(`/vendors/${vendor.slug}`),
      images: [absoluteUrl(imageUrl)],
    },
    twitter: {
      ...metadata.twitter,
      title: `${vendor.name} | ${SITE_NAME}`,
      images: [absoluteUrl(imageUrl)],
    },
  };
}

export default async function VendorProfilePage({ params }: PageProps) {
  const { slug } = await params;
  const vendor = await getVendorBySlug(slug);

  if (!vendor) return notFound();

  const trust = await getVendorTrustSnapshot(vendor.id);

  const location = [vendor.suburb, vendor.city].filter(Boolean).join(", ");
  const isAlcoholVendor = vendor.products.some((item) => item.isAlcohol);
  const vendorUrl = absoluteUrl(`/vendors/${vendor.slug}`);
  const cuisines = normalizeCuisine(vendor.cuisine);
  const imageUrl = vendor.image || (isAlcoholVendor ? "/vendors/vegan.jpg" : "/vendors/grill.jpg");
  const menuItemCount = vendor.sections.reduce((sum, section) => sum + section.items.length, 0);
  // Approved shop products show under the menu, so a store can sell both.
  const visibleMenuCount = menuItemCount + vendor.products.length;
  // Bigger catalogues (a drinks store) are split into aisles with a jump bar, like the big apps.
  const groupedAisles = groupIntoAisles(vendor.products);
  const aisles =
    vendor.products.length >= 12 && groupedAisles.length >= 2
      ? groupedAisles
      : [{ id: "products", title: "", items: vendor.products }];
  // Products on their own special lead the page (a store-wide special is shown as a banner).
  const specialProducts = vendor.storeWideSpecial
    ? []
    : vendor.products.filter((product) => product.wasPriceCents).slice(0, 8);
  const vendorHours: OperatingHourView[] =
    "hours" in vendor && Array.isArray(vendor.hours) ? (vendor.hours as OperatingHourView[]) : [];
  const hoursState = getVendorHoursState(
    vendorHours,
    vendor.isActive,
    "temporaryClosed" in vendor && Boolean(vendor.temporaryClosed),
  );
  const hasReviews = trust.reviewCount > 0 && trust.averageRating != null;
  const coverImage =
    "coverImage" in vendor && typeof vendor.coverImage === "string" && vendor.coverImage.trim()
      ? vendor.coverImage
      : null;
  const savedType =
    "storeType" in vendor && typeof vendor.storeType === "string" ? vendor.storeType : null;
  const storeType =
    savedType && savedType !== "Other" ? savedType : isAlcoholVendor ? "Liquor store" : null;
  const storeSubtitle = [storeType, location].filter(Boolean).join(" · ");

  const vendorSchema = {
    "@context": "https://schema.org",
    // The closest schema.org type, so Google lists the store correctly.
    "@type":
      /liquor|tavern|bottle/i.test(storeType ?? "") || isAlcoholVendor
        ? "LiquorStore"
        : /grocer|spaza|supermarket|butcher/i.test(storeType ?? "")
          ? "GroceryStore"
          : "FoodEstablishment",
    name: vendor.name,
    url: vendorUrl,
    image: absoluteUrl(imageUrl),
    telephone: vendor.phone || undefined,
    priceRange: "R",
    servesCuisine: cuisines,
    address: {
      "@type": "PostalAddress",
      streetAddress: vendor.address || undefined,
      addressLocality: vendor.city || undefined,
      addressRegion: vendor.province || undefined,
      addressCountry: "ZA",
    },
    openingHoursSpecification: vendorHours.map((entry) => ({
      "@type": "OpeningHoursSpecification",
      dayOfWeek: DAY_LABELS[entry.day],
      opens: entry.closed ? undefined : formatMinutes(entry.openMin),
      closes: entry.closed ? undefined : formatMinutes(entry.closeMin),
    })),
    hasMenu: vendorUrl,
  };

  const menuSchema = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: `${vendor.name} menu`,
    itemListElement: vendor.products.slice(0, 30).map((product, index) => ({
      "@type": "ListItem",
      position: index + 1,
      item: {
        "@type": "Product",
        name: product.name,
        description: product.description || undefined,
        image: product.image ? absoluteUrl(product.image) : undefined,
        offers: {
          "@type": "Offer",
          priceCurrency: "ZAR",
          price: (product.priceCents / 100).toFixed(2),
          availability: product.inStock
            ? "https://schema.org/InStock"
            : "https://schema.org/OutOfStock",
        },
      },
    })),
  };

  return (
    <main className="min-h-screen bg-white text-slate-900">
      <StructuredData data={vendorSchema} />
      <StructuredData data={menuSchema} />
      <MainHeader />
      {isAlcoholVendor ? <AgeGate /> : null}

      <section className="border-b border-slate-200">
        <div className="store-panel relative h-32 md:h-44">
          {coverImage ? (
            <Image src={coverImage} alt="" fill sizes="100vw" className="object-cover" priority />
          ) : null}
        </div>
        <div className="container pb-8">
          <div className="flex flex-col gap-5 md:flex-row md:items-start md:justify-between">
            <div className="flex items-start gap-4 md:gap-5">
              <div className="relative -mt-12 h-24 w-24 shrink-0 overflow-hidden rounded-2xl bg-white shadow-xl ring-4 ring-lethela-secondary md:-mt-14 md:h-28 md:w-28">
                {vendor.image ? (
                  <Image
                    src={vendor.image}
                    alt={`${vendor.name} logo`}
                    fill
                    sizes="112px"
                    className="object-contain p-2"
                    priority
                  />
                ) : (
                  <span className="grid h-full w-full place-items-center bg-lethela-primary text-3xl font-bold">
                    {vendor.name.slice(0, 2).toUpperCase()}
                  </span>
                )}
              </div>
              <div className="min-w-0 pt-4">
                <h1 className="text-3xl font-bold leading-tight tracking-tight md:text-4xl">
                  {vendor.name}
                </h1>
                {storeSubtitle ? (
                  <p className="mt-1 text-sm text-slate-600 md:text-base">{storeSubtitle}</p>
                ) : null}
              </div>
            </div>
            <div className="flex flex-wrap gap-2 md:pt-5">
              {vendor.phone ? (
                <a
                  href={`tel:${vendor.phone.replace(/\s+/g, "")}`}
                  className="press inline-flex min-h-10 items-center gap-2 rounded-full border border-slate-200 px-4 text-sm font-medium transition-colors hover:bg-slate-100"
                >
                  <Phone aria-hidden className="h-4 w-4" />
                  Call store
                </a>
              ) : null}
              <Link
                href="/track"
                className="press inline-flex min-h-10 items-center gap-2 rounded-full border border-slate-200 px-4 text-sm font-medium transition-colors hover:bg-slate-100"
              >
                <PackageSearch aria-hidden className="h-4 w-4" />
                Track order
              </Link>
            </div>
          </div>

          <dl className="mt-7 grid gap-px overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 sm:grid-cols-3">
            <div className="bg-white p-4">
              <dt className="text-xs font-medium text-slate-500">Today</dt>
              <dd className="mt-1.5 flex items-center gap-2 text-sm">
                <span
                  aria-hidden
                  className={`h-2 w-2 rounded-full ${hoursState.isOpenNow ? "bg-emerald-500" : "bg-slate-300"}`}
                />
                <span className="font-semibold">
                  {hoursState.isOpenNow ? "Open now" : "Closed"}
                </span>
                <span className="text-slate-500">· {hoursState.todayLabel}</span>
              </dd>
            </div>
            <div className="bg-white p-4">
              <dt className="text-xs font-medium text-slate-500">Delivery</dt>
              <dd className="mt-1.5 text-sm">
                <span className="font-semibold">Lethela riders</span>
                <span className="text-slate-500">
                  {" "}
                  · {vendor.etaMins}–{vendor.etaMins + 10} min
                </span>
              </dd>
            </div>
            <div className="bg-white p-4">
              <dt className="text-xs font-medium text-slate-500">Rating</dt>
              <dd className="mt-1.5 text-sm">
                {hasReviews ? (
                  <>
                    <span className="font-semibold">{trust.averageRating!.toFixed(1)} / 5</span>
                    <span className="text-slate-500"> · {trust.reviewCount} reviews</span>
                  </>
                ) : (
                  <span className="font-semibold">New on Lethela</span>
                )}
                {vendor.halaal ? <span className="text-slate-500"> · Halaal</span> : null}
              </dd>
            </div>
          </dl>

          <div className="mt-4 flex flex-col gap-3 text-xs text-slate-500 md:flex-row md:items-start md:justify-between">
            <p className="max-w-2xl leading-5">
              {PUBLIC_PRICE_WORDING} {PUBLIC_DELIVERY_WORDING}
            </p>
            {vendorHours.length > 0 ? (
              <details className="group shrink-0 md:min-w-72">
                <summary className="flex cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-slate-700 hover:text-slate-900 [&::-webkit-details-marker]:hidden">
                  <Clock aria-hidden className="h-4 w-4" />
                  Opening hours
                  <ChevronDown
                    aria-hidden
                    className="h-4 w-4 transition-transform group-open:rotate-180"
                  />
                </summary>
                <ul className="mt-3 grid gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
                  {vendorHours.map((entry) => (
                    <li key={entry.day} className="flex items-center justify-between gap-6">
                      <span className="text-slate-600">{DAY_LABELS[entry.day]}</span>
                      <span className="tabular-nums text-slate-700">
                        {entry.closed
                          ? "Closed"
                          : `${formatMinutes(entry.openMin)} – ${formatMinutes(entry.closeMin)}`}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </div>

          {vendor.specials.length > 0 ? (
            <div className="mt-5 rounded-2xl border border-lethela-primary/40 bg-lethela-primary/10 p-4">
              <div className="text-xs text-slate-600">Live specials</div>
              <ul className="mt-2 space-y-1 text-sm text-slate-900">
                {vendor.specials.map((special) => (
                  <li key={special.id}>
                    {special.title} ({special.discountPct}% off)
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </section>

      {vendor.storeWideSpecial || specialProducts.length > 0 ? (
        <section className="container pt-8 md:pt-10" aria-labelledby="store-specials">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
            <h2 id="store-specials" className="text-2xl font-bold tracking-tight">
              Specials
            </h2>
            {vendor.storeWideSpecial ? (
              <p className="rounded-full bg-lethela-primary px-3 py-1 text-sm font-semibold text-white">
                {vendor.storeWideSpecial.title}: {vendor.storeWideSpecial.discountPct}% off
                everything until{" "}
                {new Date(vendor.storeWideSpecial.endsAt).toLocaleDateString("en-ZA", {
                  day: "numeric",
                  month: "short",
                  timeZone: "Africa/Johannesburg",
                })}
              </p>
            ) : null}
          </div>
          {specialProducts.length > 0 ? (
            <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
              {specialProducts.map((product) => (
                <ProductCard
                  key={`special-${product.id}`}
                  variant="store"
                  p={{
                    id: product.id,
                    name: product.name,
                    description: product.description,
                    image: product.image,
                    isAlcohol: product.isAlcohol,
                    priceCents: product.priceCents,
                    wasPriceCents: product.wasPriceCents,
                    discountPct: product.discountPct,
                    vendor: {
                      id: vendor.id,
                      name: vendor.name,
                      slug: vendor.slug,
                      deliveryFee: vendor.deliveryFee,
                    },
                  }}
                />
              ))}
            </div>
          ) : null}
        </section>
      ) : null}

      <section className="container py-8 md:py-10">
        <div className="mb-5 flex items-end justify-between gap-4">
          <h2 className="text-2xl font-bold tracking-tight">Menu</h2>
          <span className="text-sm text-slate-500">{visibleMenuCount} items</span>
        </div>

        {vendor.sections.length > 0 ? (
          <>
            <div className="mb-6 flex flex-wrap gap-2">
              {vendor.sections.map((section) => (
                <a
                  key={section.id}
                  href={`#${section.id}`}
                  className="rounded-full border border-slate-200 px-3 py-2 text-xs text-slate-600 transition-colors hover:border-slate-300 hover:text-slate-900"
                >
                  {section.title}
                </a>
              ))}
            </div>
            <MenuSectionList
              vendorId={vendor.id}
              vendorSlug={vendor.slug}
              deliveryFeeCents={vendor.deliveryFee}
              sections={vendor.sections}
            />
          </>
        ) : vendor.products.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
            No products listed yet.
          </div>
        ) : null}

        {vendor.products.length > 0 && vendor.sections.length > 0 ? (
          <h3 className="mb-3 mt-8 text-lg font-semibold">More from this store</h3>
        ) : null}
        {aisles.length > 1 ? (
          <nav
            aria-label="Aisles"
            className="sticky top-16 z-20 -mx-4 mb-6 flex gap-2 overflow-x-auto border-b border-slate-200 bg-white/95 px-4 py-3 sm:top-20"
          >
            {aisles.map((aisle) => (
              <a
                key={aisle.id}
                href={`#aisle-${aisle.id}`}
                className="shrink-0 rounded-full border border-slate-200 px-3 py-1.5 text-sm text-slate-700 transition-colors hover:border-lethela-primary hover:text-slate-900"
              >
                {aisle.title} <span className="text-slate-500">{aisle.items.length}</span>
              </a>
            ))}
          </nav>
        ) : null}
        {vendor.products.length > 0
          ? aisles.map((aisle) => (
              <div
                key={aisle.id}
                id={`aisle-${aisle.id}`}
                className="scroll-mt-36 [&:not(:first-of-type)]:mt-10"
              >
                {aisle.title ? (
                  <h3 className="mb-4 text-xl font-bold tracking-tight">
                    {aisle.title}{" "}
                    <span className="text-sm font-normal text-slate-500">{aisle.items.length}</span>
                  </h3>
                ) : null}
                <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
                  {aisle.items.map((product) => (
                    <ProductCard
                      key={product.id}
                      variant="store"
                      p={{
                        id: product.id,
                        name: product.name,
                        description: product.description,
                        image: product.image,
                        isAlcohol: product.isAlcohol,
                        priceCents: product.priceCents,
                        wasPriceCents: product.wasPriceCents,
                        discountPct: product.discountPct,
                        vendor: {
                          id: vendor.id,
                          name: vendor.name,
                          slug: vendor.slug,
                          deliveryFee: vendor.deliveryFee,
                        },
                      }}
                    />
                  ))}
                </div>
              </div>
            ))
          : null}
      </section>

      {trust.recentReviews.length > 0 ? (
        <section className="container pb-10">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-2xl font-semibold">Customer reviews</h2>
            <span className="text-xs text-slate-600">{trust.reviewCount} verified ratings</span>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {trust.recentReviews.map((review, index) => (
              <article
                key={`${review.userName}-${index}`}
                className="rounded-xl border border-slate-200 bg-slate-50 p-4"
              >
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-medium text-slate-900">{review.userName}</div>
                    <div className="text-xs text-slate-500">{review.productName}</div>
                  </div>
                  <div className="text-sm text-slate-700">{review.rating}/5</div>
                </div>
                <p className="mt-3 text-sm text-slate-600">{review.comment}</p>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      <Footer />
    </main>
  );
}
