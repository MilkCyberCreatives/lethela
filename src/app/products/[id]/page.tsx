import type { Metadata } from "next";
import Image from "next/image";
import { isPhotoLibraryImage } from "@/lib/product-images";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import AgeGate from "@/components/AgeGate";
import Footer from "@/components/Footer";
import MainHeader from "@/components/MainHeader";
import ProductCard from "@/components/ProductCard";
import { productBlurb } from "@/lib/product-text";
import { productFactRows, productFacts } from "@/lib/product-facts";
import StructuredData from "@/components/StructuredData";
import { getFallbackProducts } from "@/lib/catalog-fallback";
import { shouldUseCatalogFallbackBeforeQuery } from "@/lib/catalog-runtime";
import { isPublicMarketplaceProduct } from "@/lib/public-catalog";
import { runBoundedDbQuery } from "@/lib/query-timeout";
import { buildPageMetadata } from "@/lib/seo";
import { absoluteUrl } from "@/lib/site";
import { pickSuggestions } from "@/lib/cart-suggestions";
import { bestSpecialFor, priceWithSpecial } from "@/lib/special-pricing";
import { getActiveSpecials } from "@/lib/specials";
import PriceTag, { PackBadge } from "@/components/PriceTag";

type PageProps = { params: Promise<{ id: string }> };

// Serve product pages from the ISR cache and refresh them in the background.
export const revalidate = 300;

const getStoreProduct = async (id: string) => {
  const fallback = getFallbackProducts().find((item) => item.id === id) ?? null;
  if (fallback && shouldUseCatalogFallbackBeforeQuery()) return fallback;

  const product = await runBoundedDbQuery((db) =>
    db.product.findFirst({
      where: {
        id,
        inStock: true,
        status: "APPROVED",
        OR: [
          { isAlcohol: false },
          {
            isAlcohol: true,
            vendor: {
              liquorVerificationStatus: "APPROVED",
              liquorLicenceUrl: { not: null },
              liquorLicenceExpiry: { gt: new Date() },
            },
          },
        ],
        vendor: {
          isActive: true,
          status: { in: ["ACTIVE", "APPROVED"] },
          temporaryClosed: false,
          phone: { not: null },
          email: { not: null },
          address: { not: null },
          city: { not: null },
          province: { not: null },
          hours: { some: { closed: false } },
        },
      },
      select: {
        id: true,
        name: true,
        description: true,
        priceCents: true,
        image: true,
        isAlcohol: true,
        status: true,
        vendor: {
          select: {
            id: true,
            name: true,
            slug: true,
            deliveryFee: true,
            etaMins: true,
            cuisine: true,
            status: true,
            isActive: true,
            temporaryClosed: true,
            phone: true,
            address: true,
            suburb: true,
            city: true,
            province: true,
            municipality: true,
            township: true,
            sectionArea: true,
            storeType: true,
            liquorLicenceExpiry: true,
            liquorVerificationStatus: true,
            _count: { select: { products: true, items: true, hours: true } },
          },
        },
      },
    }),
  ).catch(() => null);

  if (!product) return shouldUseCatalogFallbackBeforeQuery() ? fallback : null;
  const publicProduct = {
    ...product,
    inStock: true,
    vendor: {
      ...product.vendor,
      email: "verified@lethela.local",
      hasBanking: true,
      hasKycDocuments: true,
      liquorLicenceUrl: product.isAlcohol ? "verified" : null,
      _count: { ...product.vendor._count, products: 1 },
    },
  };
  if (isPublicMarketplaceProduct(publicProduct)) return product;
  return shouldUseCatalogFallbackBeforeQuery() ? fallback : null;
};

// Customers see Lethela's price: the store's price, less any running special, plus the markup.
const getProduct = cache(async (id: string) => {
  const product = await getStoreProduct(id);
  if (!product) return product;
  const vendorId = product.vendor?.id ?? null;
  const specials = vendorId ? await getActiveSpecials([vendorId]) : [];
  const price = priceWithSpecial(
    product.priceCents,
    vendorId ? bestSpecialFor(specials, vendorId, product.id) : null,
  );
  return {
    ...product,
    priceCents: price.priceCents,
    wasPriceCents: price.wasPriceCents,
    discountPct: price.discountPct,
  };
});

// "More from this store": other items from the same store, with photos first. Next to liquor,
// mixers, ice and snacks lead, so customers remember them.
async function getMoreFromStore(vendorId: string, productId: string, isAlcohol: boolean) {
  const [rows, specials] = await Promise.all([
    runBoundedDbQuery((db) =>
      db.product.findMany({
        where: {
          vendorId,
          id: { not: productId },
          inStock: true,
          status: "APPROVED",
          ...(isAlcohol ? {} : { isAlcohol: false }),
        },
        select: {
          id: true,
          name: true,
          description: true,
          priceCents: true,
          image: true,
          isAlcohol: true,
        },
        orderBy: { updatedAt: "desc" },
        take: 60,
      }),
    ).catch(() => []),
    getActiveSpecials([vendorId]),
  ]);
  const addOns = new Set(
    pickSuggestions(rows, { exclude: new Set(), cartHasAlcohol: isAlcohol, limit: 4 }).map(
      (row) => row.id,
    ),
  );
  return [...rows]
    .sort(
      (a, b) =>
        Number(addOns.has(b.id)) - Number(addOns.has(a.id)) ||
        Number(Boolean(b.image)) - Number(Boolean(a.image)),
    )
    .slice(0, 8)
    .map((row) => {
      const price = priceWithSpecial(row.priceCents, bestSpecialFor(specials, vendorId, row.id));
      return {
        ...row,
        priceCents: price.priceCents,
        wasPriceCents: price.wasPriceCents,
        discountPct: price.discountPct,
      };
    });
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const product = await getProduct(id);
  if (!product) return { title: "Product not found", robots: { index: false, follow: false } };
  const where = product.vendor as { township?: string | null; suburb?: string | null };
  const area = where.township || where.suburb || null;
  return buildPageMetadata({
    title: product.name,
    // Google shows this under the result: name, price, store and area first, then the details.
    description: [
      `${product.name}, R${(product.priceCents / 100).toFixed(2)} from ${product.vendor.name}${
        area ? ` in ${area}` : ""
      }. Delivered by Lethela.`,
      productBlurb(product.description, product.vendor.name) ||
        productFacts(product).summary ||
        null,
    ]
      .filter(Boolean)
      .join(" ")
      .slice(0, 300),
    path: `/products/${encodeURIComponent(product.id)}`,
    image: product.image || undefined,
  });
}

export default async function ProductDetailPage({ params }: PageProps) {
  const { id } = await params;
  const product = await getProduct(id);
  if (!product) notFound();
  const facts = productFacts(product);
  const factRows = productFactRows(facts);
  const moreFromStore = product.vendor?.id
    ? await getMoreFromStore(product.vendor.id, product.id, Boolean(product.isAlcohol))
    : [];

  const productUrl = absoluteUrl(`/products/${encodeURIComponent(product.id)}`);
  const schema = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.description || undefined,
    image: product.image
      ? /^https?:\/\//.test(product.image)
        ? product.image
        : absoluteUrl(product.image)
      : undefined,
    brand: { "@type": "Brand", name: product.vendor.name },
    offers: {
      "@type": "Offer",
      url: productUrl,
      priceCurrency: "ZAR",
      price: (product.priceCents / 100).toFixed(2),
      availability: "https://schema.org/InStock",
    },
  };

  return (
    <main className="min-h-screen bg-white text-slate-900">
      <StructuredData data={schema} />
      {product.isAlcohol ? <AgeGate /> : null}
      <MainHeader />
      <section className="container grid gap-8 py-10 md:grid-cols-[minmax(0,1fr),minmax(320px,0.8fr)] md:py-14">
        <div
          className={`relative min-h-72 overflow-hidden rounded-2xl border border-slate-200 md:min-h-[480px] ${product.image ? "bg-white" : "bg-slate-50"}`}
        >
          {product.image ? (
            <Image
              src={product.image}
              alt={product.name}
              fill
              priority
              sizes="(min-width:768px) 55vw, 100vw"
              className="object-contain p-6"
            />
          ) : null}
          {product.image ? <PackBadge count={facts.packCount} large /> : null}
          {product.image ? null : (
            <div aria-hidden="true" className="grid h-full min-h-72 place-items-center">
              <span className="grid h-24 w-24 place-items-center rounded-full bg-slate-100 text-4xl font-bold text-slate-500">
                {product.name.trim().charAt(0).toUpperCase()}
              </span>
            </div>
          )}
          {isPhotoLibraryImage(product.image) ? (
            <a
              href="https://world.openfoodfacts.org"
              target="_blank"
              rel="noopener noreferrer"
              className="absolute bottom-2 right-2 rounded bg-black/60 px-2 py-0.5 text-[11px] text-white/80"
            >
              Photo: Open Food Facts (CC BY-SA)
            </a>
          ) : null}
        </div>
        <div className="self-center">
          {product.isAlcohol ? (
            <p className="mb-2 text-sm font-semibold text-slate-600">Liquor · 18+</p>
          ) : null}
          <h1 className="text-3xl font-bold md:text-4xl">{product.name}</h1>
          <p className="mt-3 text-2xl font-semibold">
            <PriceTag priceCents={product.priceCents} wasPriceCents={product.wasPriceCents} />
          </p>
          <p className="mt-4 leading-7 text-slate-600">
            {productBlurb(product.description, product.vendor.name) ||
              facts.summary ||
              "Available now for delivery in your area."}
          </p>
          {factRows.length > 0 ? (
            <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <h2 className="text-sm font-semibold text-slate-900">What you get</h2>
              <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
                {factRows.map((row) => (
                  <div key={row.label} className="contents">
                    <dt className="text-slate-500">{row.label}</dt>
                    <dd className="font-medium text-slate-700">{row.value}</dd>
                  </div>
                ))}
              </dl>
              {facts.packCount ? (
                <p className="mt-3 text-xs text-slate-500">
                  The price shown is for the whole pack, not one item.
                </p>
              ) : null}
            </div>
          ) : null}
          <Link
            href={`/vendors/${product.vendor.slug}`}
            className="mt-5 inline-flex text-sm font-semibold text-lethela-primary hover:underline"
          >
            Sold by {product.vendor.name}
          </Link>
          {product.isAlcohol ? (
            <p className="mt-4 rounded-lg border border-amber-200/20 bg-amber-300/10 p-4 text-sm text-amber-50">
              For adults 18 and older. Valid ID may be required at delivery.
            </p>
          ) : null}
          <div className="mt-6 max-w-md">
            <h2 className="sr-only">Order {product.name}</h2>
            <ProductCard p={product} showMealPreference={false} actionOnly />
          </div>
        </div>
      </section>
      {moreFromStore.length > 0 ? (
        <section className="container pb-12" aria-labelledby="more-from-store">
          <div className="mb-4 flex items-end justify-between gap-3">
            <h2 id="more-from-store" className="text-xl font-bold tracking-tight md:text-2xl">
              More from {product.vendor.name}
            </h2>
            <Link
              href={`/vendors/${product.vendor.slug}`}
              className="text-sm font-semibold text-lethela-primary hover:underline"
            >
              View store
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4">
            {moreFromStore.map((item) => (
              <ProductCard
                key={item.id}
                variant="store"
                p={{
                  ...item,
                  vendor: {
                    id: product.vendor.id,
                    name: product.vendor.name,
                    slug: product.vendor.slug,
                    deliveryFee:
                      "deliveryFee" in product.vendor ? product.vendor.deliveryFee : null,
                  },
                }}
              />
            ))}
          </div>
        </section>
      ) : null}
      <Footer />
    </main>
  );
}
