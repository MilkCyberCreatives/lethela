import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import MainHeader from "@/components/MainHeader";
import Footer from "@/components/Footer";
import AgeGate from "@/components/AgeGate";
import HomeProductCard from "@/components/HomeProductCard";
import StructuredData from "@/components/StructuredData";
import { runBoundedDbQuery } from "@/lib/query-timeout";
import { canReadSqliteCatalog, getSqliteCatalogProducts } from "@/lib/sqlite-catalog";
import { getFallbackCategoryProducts } from "@/lib/catalog-fallback";
import {
  shouldFallbackWhenCatalogEmpty,
  shouldPreferCatalogFallback,
  shouldUseCatalogFallbackBeforeQuery,
} from "@/lib/catalog-runtime";
import {
  CATEGORY_CONTENT,
  TOWNSHIP_CATEGORIES,
  categoryToSlug,
  inferProductCategory,
  slugToCategory,
  type TownshipCategory,
} from "@/lib/categories";
import { SITE_NAME, absoluteUrl } from "@/lib/site";
import { buildPageMetadata } from "@/lib/seo";
import {
  isPublicCatalogProduct,
  isPublicMarketplaceVendor,
  photosFirst,
} from "@/lib/public-catalog";
import { withCustomerPrice } from "@/lib/pricing";
import { getStockedCategories, liveCategoryProductWhere } from "@/lib/stocked-categories";

type PageProps = {
  params: Promise<{ category: string }>;
};

export const revalidate = 3600;

function titleForCategory(category: TownshipCategory) {
  return CATEGORY_CONTENT[category].headline;
}

function optionsLabel(category: TownshipCategory, count: number) {
  const noun = category === "Groceries" ? "grocery option" : `${category.toLowerCase()} option`;
  return `Showing ${count} ${noun}${count === 1 ? "" : "s"} on ${SITE_NAME}.`;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { category } = await params;
  const resolvedCategory = slugToCategory(category);
  if (!resolvedCategory) {
    return {
      title: "Category not found",
      robots: { index: false, follow: false },
    };
  }

  return buildPageMetadata({
    title: titleForCategory(resolvedCategory),
    description: CATEGORY_CONTENT[resolvedCategory].intro,
    path: `/categories/${categoryToSlug(resolvedCategory)}`,
  });
}

export default async function CategoryPage({ params }: PageProps) {
  const { category } = await params;
  if (categoryToSlug(category) === "alcohol") {
    redirect("/categories/liquor");
  }
  const resolvedCategory = slugToCategory(category);
  if (!resolvedCategory) return notFound();
  const isLiquorCategory = resolvedCategory === "Liquor";

  const sqliteItems =
    !isLiquorCategory && !shouldPreferCatalogFallback() && canReadSqliteCatalog()
      ? await getSqliteCatalogProducts({ category: resolvedCategory, take: 120, alcohol: "false" })
      : null;

  // In demo-catalogue mode (DEMO_CATALOG_MODE) or on a local SQLite runtime,
  // serve the curated fallback catalogue so every demo category is populated
  // without a live database. The liquor catalogue remains protected by AgeGate.
  const fallbackItems =
    !sqliteItems && shouldUseCatalogFallbackBeforeQuery()
      ? getFallbackCategoryProducts(resolvedCategory)
      : null;

  const dbItems =
    sqliteItems || fallbackItems
      ? []
      : await runBoundedDbQuery((db) =>
          db.product.findMany({
            where: liveCategoryProductWhere(isLiquorCategory),
            orderBy: { updatedAt: "desc" },
            // Every product is read and sorted into its category below. Reading only the newest
            // 120 left categories empty once a big store added its whole range.
            take: isLiquorCategory ? 120 : 3000,
            select: {
              id: true,
              name: true,
              description: true,
              priceCents: true,
              image: true,
              isAlcohol: true,
              vendor: {
                select: {
                  id: true,
                  name: true,
                  slug: true,
                  status: true,
                  isActive: true,
                  phone: true,
                  address: true,
                  suburb: true,
                  city: true,
                  province: true,
                  municipality: true,
                  township: true,
                  sectionArea: true,
                  storeType: true,
                  cuisine: true,
                  etaMins: true,
                  deliveryFee: true,
                  liquorLicenceExpiry: true,
                  liquorVerificationStatus: true,
                  _count: { select: { products: true, items: true, hours: true } },
                },
              },
            },
          }),
        )
          // Customers see Lethela's price: the store's price plus the markup.
          .then((rows) => rows.map((row) => withCustomerPrice(row)))
          .catch(() => []);

  const verifiedPublicVendor = <T extends (typeof dbItems)[number]["vendor"]>(vendor: T) => ({
    ...vendor,
    email: "verified@lethela.local",
    hasBanking: true,
    hasKycDocuments: true,
    liquorLicenceUrl: isLiquorCategory ? "verified" : null,
  });

  const liveItems = sqliteItems
    ? sqliteItems
    : fallbackItems
      ? fallbackItems
      : isLiquorCategory
        ? dbItems.filter(
            (item) =>
              item.isAlcohol &&
              item.vendor.liquorVerificationStatus === "APPROVED" &&
              Boolean(
                item.vendor.liquorLicenceExpiry &&
                  new Date(item.vendor.liquorLicenceExpiry).getTime() > Date.now(),
              ) &&
              isPublicMarketplaceVendor(verifiedPublicVendor(item.vendor)),
          )
        : dbItems.length > 0
          ? dbItems.filter(
              (item) =>
                isPublicCatalogProduct(item) &&
                isPublicMarketplaceVendor(verifiedPublicVendor(item.vendor)) &&
                inferProductCategory({
                  name: item.name,
                  description: item.description,
                  isAlcohol: item.isAlcohol,
                }) === resolvedCategory,
            )
          : shouldFallbackWhenCatalogEmpty()
            ? getFallbackCategoryProducts(resolvedCategory)
            : [];
  const items = photosFirst<(typeof liveItems)[number]>(liveItems).slice(0, 120);
  const content = CATEGORY_CONTENT[resolvedCategory];
  const stocked = items.length === 0 ? await getStockedCategories() : null;
  const elsewhere = stocked
    ? TOWNSHIP_CATEGORIES.filter((entry) => entry !== resolvedCategory && stocked.has(entry))
    : [];

  const categorySchema = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        name: `${resolvedCategory} on ${SITE_NAME}`,
        url: absoluteUrl(`/categories/${categoryToSlug(resolvedCategory)}`),
        about: resolvedCategory,
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: "Home",
            item: absoluteUrl("/"),
          },
          {
            "@type": "ListItem",
            position: 2,
            name: resolvedCategory,
            item: absoluteUrl(`/categories/${categoryToSlug(resolvedCategory)}`),
          },
        ],
      },
      {
        "@type": "ItemList",
        name: `${resolvedCategory} products`,
        itemListElement: items.slice(0, 12).map((item, index) => ({
          "@type": "ListItem",
          position: index + 1,
          item: {
            "@type": "Product",
            name: item.name,
            image: item.image || undefined,
            description: item.description || content.intro,
            offers: {
              "@type": "Offer",
              priceCurrency: "ZAR",
              price: (item.priceCents / 100).toFixed(2),
              availability: "https://schema.org/InStock",
              url: absoluteUrl(`/vendors/${item.vendor?.slug || ""}`),
            },
            brand: {
              "@type": "Brand",
              name: item.vendor?.name || SITE_NAME,
            },
          },
        })),
      },
    ],
  };

  return (
    <main className="min-h-screen bg-white text-slate-900">
      <StructuredData data={categorySchema} />
      {isLiquorCategory ? <AgeGate /> : null}
      <MainHeader />

      <section className="container py-10">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-bold md:text-4xl">{titleForCategory(resolvedCategory)}</h1>
          {isLiquorCategory ? (
            <span className="rounded-full border border-lethela-primary/40 bg-lethela-primary px-2 py-1 text-xs font-semibold text-white">
              18+
            </span>
          ) : null}
        </div>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600">{content.intro}</p>
        {isLiquorCategory ? (
          <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900">
            You must be 18 years or older to view liquor products. Liquor is sold by licensed
            vendors only. Lethela provides marketplace and delivery support. Valid ID may be
            required on delivery.
          </p>
        ) : null}

        {items.length === 0 ? (
          <div className="mt-6 max-w-3xl rounded-lg border border-slate-200 bg-slate-50 p-5 text-sm leading-6 text-slate-600">
            <h2 className="font-semibold text-slate-900">
              {isLiquorCategory
                ? "No licensed liquor store is live in this area right now."
                : `No shop on ${SITE_NAME} lists ${resolvedCategory.toLowerCase()} right now.`}
            </h2>
            {elsewhere.length > 0 ? (
              <>
                <p className="mt-1">Here is what you can find today:</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {elsewhere.map((entry) => (
                    <Link
                      key={entry}
                      href={`/categories/${categoryToSlug(entry)}`}
                      className="inline-flex min-h-11 items-center rounded-full border border-slate-300 bg-white px-4 font-semibold text-slate-900 transition hover:border-lethela-primary"
                    >
                      {entry}
                      {entry === "Liquor" ? " 18+" : ""}
                    </Link>
                  ))}
                </div>
              </>
            ) : null}
            <div className="mt-4 flex flex-wrap gap-3">
              <Link
                href="/#vendors-near-you"
                className="inline-flex min-h-11 items-center rounded-full bg-lethela-primary px-5 font-semibold text-white hover:bg-lethela-primary/90"
              >
                Browse shops
              </Link>
              <Link
                href="/vendors/register"
                className="inline-flex min-h-11 items-center rounded-full border border-slate-300 px-5 font-semibold text-slate-900 hover:bg-white"
              >
                Sell this on {SITE_NAME}
              </Link>
            </div>
          </div>
        ) : (
          <h2 className="mt-8 text-sm font-normal text-slate-600">
            {optionsLabel(resolvedCategory, items.length)}
          </h2>
        )}

        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((product) => (
            <HomeProductCard
              key={product.id}
              product={{
                id: product.id,
                name: product.name,
                description: product.description,
                image: product.image,
                isAlcohol: product.isAlcohol,
                priceCents: product.priceCents,
                vendor: product.vendor,
                category: resolvedCategory,
              }}
            />
          ))}
        </div>
      </section>

      <Footer />
    </main>
  );
}
