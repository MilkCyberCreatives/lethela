import Link from "next/link";
import type { Metadata } from "next";
import MainHeader from "@/components/MainHeader";
import Footer from "@/components/Footer";
import StructuredData from "@/components/StructuredData";
import VoiceSearchButton from "@/components/VoiceSearchButton";
import { searchCatalog, searchCatalogDetailed } from "@/lib/search";
import { loadSearchProducts } from "@/lib/search-products";
import ProductCard from "@/components/ProductCard";
import { cookies } from "next/headers";
import SearchAgeGate from "@/components/SearchAgeGate";
import { SITE_NAME, absoluteUrl } from "@/lib/site";
import { isOrderingPaused } from "@/lib/ordering";
import { buildWhatsAppSupportLink } from "@/lib/support";

type SearchParamValue = string | string[] | undefined;
type SearchParams =
  | { q?: SearchParamValue; liquor?: SearchParamValue }
  | Promise<{ q?: SearchParamValue; liquor?: SearchParamValue }>;

function parseQuery(value: SearchParamValue) {
  if (Array.isArray(value)) return String(value[0] || "").trim();
  return String(value || "").trim();
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: SearchParams;
}): Promise<Metadata> {
  const params = await Promise.resolve(searchParams);
  const query = parseQuery(params.q).slice(0, 80);

  if (!query) {
    return {
      title: "Search",
      description: `Search vendors, products, groceries and township favourites on ${SITE_NAME}.`,
      alternates: { canonical: "/search" },
      openGraph: {
        title: `Search township delivery on ${SITE_NAME}`,
        description: `Find approved township vendors, spaza shops, groceries, kota, meals and restaurants on ${SITE_NAME}.`,
        url: absoluteUrl("/search"),
      },
    };
  }

  return {
    title: `Search: ${query}`,
    description: `Search results for "${query}" on ${SITE_NAME}.`,
    alternates: { canonical: `/search?q=${encodeURIComponent(query)}` },
    robots: { index: false, follow: true },
    openGraph: {
      title: `Search ${query} on ${SITE_NAME}`,
      description: `Find ${query}, approved vendors, groceries and local food delivery options on ${SITE_NAME}.`,
      url: absoluteUrl(`/search?q=${encodeURIComponent(query)}`),
    },
  };
}

export default async function SearchPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await Promise.resolve(searchParams);
  const query = parseQuery(params.q).slice(0, 180);
  const { hits: liveResults, correctedQuery } =
    query.length >= 2
      ? await searchCatalogDetailed(query, { limit: 24 })
      : { hits: [], correctedQuery: null };
  // Products show as full cards (photo, price, add to cart); stores and categories as links.
  const allProducts = await loadSearchProducts(
    liveResults.filter((item) => item.kind === "product").map((item) => item.id),
  );
  // Liquor needs the 18+ check. When the search is plainly for drinks (every item is liquor) the
  // check opens straight away; when it is mixed ("coke" also finds a rum and cola), the drinks
  // wait behind a link, so someone looking for a cold drink is not stopped by a liquor wall.
  const ageVerified = (await cookies()).get("age_verified")?.value === "1";
  const liquorCount = allProducts.filter((product) => product.isAlcohol).length;
  const onlyLiquor = liquorCount > 0 && liquorCount === allProducts.length;
  const askedForLiquor = parseQuery(params.liquor) === "1";
  const showLiquor = ageVerified || onlyLiquor || askedForLiquor;
  const products = showLiquor ? allProducts : allProducts.filter((product) => !product.isAlcohol);
  const hiddenLiquor = showLiquor ? 0 : liquorCount;
  // Stores come before products, categories after them.
  const stores = liveResults.filter((item) => item.kind === "vendor");
  const categories = liveResults.filter((item) => item.kind === "category");
  // Only suggest searches that find something today, so no chip leads to an empty page.
  const suggestionTerms = ["coke", "red bull", "ice", "chips", "water", "kota", "chicken", "bread"];
  const suggestions = (
    await Promise.all(
      suggestionTerms.map(async (term) =>
        (await searchCatalog(term, { limit: 1 })).some((hit) => hit.kind !== "category")
          ? term
          : null,
      ),
    )
  ).filter((term): term is string => Boolean(term));
  const categoryChips = [{ label: "Liquor 18+", href: "/categories/liquor" }];

  const itemListSchema =
    query.length >= 2
      ? {
          "@context": "https://schema.org",
          "@type": "ItemList",
          name: `Search results for ${query}`,
          itemListElement: liveResults.slice(0, 10).map((item, index) => ({
            "@type": "ListItem",
            position: index + 1,
            url: absoluteUrl(item.href || (item.slug ? `/vendors/${item.slug}` : "/")),
            name: item.title,
          })),
        }
      : null;

  return (
    <main className="min-h-screen bg-white text-slate-900">
      <MainHeader />
      {!ageVerified && showLiquor && liquorCount > 0 ? <SearchAgeGate query={query} /> : null}

      <section className="container py-8 md:py-10">
        {itemListSchema ? <StructuredData data={itemListSchema} /> : null}

        <div className="max-w-3xl">
          <h1 className="text-3xl font-bold md:text-5xl">Find food and groceries nearby</h1>
          <p className="mt-3 text-sm leading-6 text-slate-600 md:text-base">
            Search approved Lethela vendors, menu items, specials and township favourites ready for
            delivery.
          </p>
        </div>

        <form
          action="/search"
          method="get"
          className="mt-6 grid max-w-3xl grid-cols-[1fr_auto] gap-3 rounded-lg border border-slate-200 bg-slate-100 p-3 sm:grid-cols-[1fr_auto_auto]"
        >
          <input
            type="search"
            name="q"
            defaultValue={query}
            required
            minLength={2}
            placeholder="Search drinks, snacks, food and stores..."
            className="min-h-12 w-full rounded-md border border-slate-200 bg-white px-4 text-base text-black outline-none ring-lethela-primary/40 transition focus:ring-4"
          />
          <button
            type="submit"
            className="order-last col-span-2 min-h-12 rounded-md bg-lethela-primary px-6 font-semibold text-white transition hover:bg-lethela-primary/90 sm:order-none sm:col-span-1"
          >
            Search
          </button>
          <VoiceSearchButton />
        </form>

        <div className="mt-4 flex flex-wrap gap-2">
          {categoryChips.map((chip) => (
            <Link
              key={chip.label}
              href={chip.href}
              className="rounded-full border border-lethela-primary/40 px-3 py-1.5 text-sm font-semibold text-lethela-primary transition hover:border-lethela-primary hover:text-slate-900"
            >
              {chip.label}
            </Link>
          ))}
          {suggestions.map((term) => (
            <Link
              key={term}
              href={`/search?q=${encodeURIComponent(term)}`}
              className="rounded-full border border-slate-200 px-3 py-1.5 text-sm text-slate-600 transition hover:border-lethela-primary hover:text-slate-900"
            >
              {term}
            </Link>
          ))}
        </div>

        {query.length < 2 ? (
          <div className="mt-8 rounded-lg border border-slate-200 bg-slate-50 p-5 text-sm text-slate-600">
            Type at least 2 characters or choose a popular search above.
          </div>
        ) : (
          <>
            {correctedQuery ? (
              <p className="mt-6 text-sm text-slate-600">
                Nothing matched &ldquo;{query}&rdquo;. Showing results for{" "}
                <span className="font-semibold text-slate-900">{correctedQuery}</span>.
              </p>
            ) : null}
            {stores.length === 0 && products.length === 0 ? (
              <div className="mt-8 max-w-3xl rounded-lg border border-slate-200 bg-slate-50 p-5 text-sm leading-6 text-slate-600">
                <p className="font-semibold text-slate-900">
                  No shop on Lethela sells &ldquo;{query}&rdquo; yet.
                </p>
                <p className="mt-1">
                  Check the spelling, try a shorter word, or try one of the searches above. If you
                  want it, tell us and we&apos;ll ask our shops to stock it.
                </p>
                <div className="mt-4 flex flex-wrap gap-3">
                  <a
                    href={buildWhatsAppSupportLink(
                      `Hello Lethela, I searched for "${query}" and couldn't find it. Please ask a shop to stock it.`,
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center rounded-full bg-lethela-primary px-5 font-semibold text-white hover:bg-lethela-primary/90"
                  >
                    Ask us to stock it
                  </a>
                  {isOrderingPaused() ? null : (
                    <Link
                      href="/buy-for-me"
                      className="inline-flex min-h-11 items-center rounded-full border border-slate-300 px-5 font-semibold text-slate-900 hover:bg-white"
                    >
                      Send us to buy it for you
                    </Link>
                  )}
                  <Link
                    href="/#vendors-near-you"
                    className="inline-flex min-h-11 items-center rounded-full border border-slate-300 px-5 font-semibold text-slate-900 hover:bg-white"
                  >
                    Browse shops
                  </Link>
                </div>
              </div>
            ) : null}
            {stores.length > 0 ? (
              <div className="mt-8">
                <h2 className="text-lg font-bold text-slate-900">Shops</h2>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {stores.map((store) => (
                    <Link
                      key={store.id}
                      href={store.href || `/vendors/${store.slug}`}
                      className="lift-card flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 transition hover:border-lethela-primary/60"
                    >
                      <span className="relative grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-full bg-slate-100 ring-1 ring-slate-200">
                        {store.image ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={store.image}
                            alt=""
                            className="h-full w-full object-contain p-1"
                          />
                        ) : (
                          <span className="text-sm font-bold text-lethela-primary">
                            {store.title.slice(0, 2).toUpperCase()}
                          </span>
                        )}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate font-semibold text-slate-900">
                          {store.title}
                        </span>
                        <span className="block truncate text-sm text-slate-500">
                          {store.subtitle || "Store"}
                        </span>
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            ) : null}
            {products.length > 0 ? (
              <div className="mt-8">
                {stores.length > 0 ? (
                  <h2 className="mb-3 text-lg font-bold text-slate-900">Items</h2>
                ) : null}
                <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
                  {products.map((product) => (
                    <ProductCard key={product.id} p={product} variant="store" />
                  ))}
                </div>
              </div>
            ) : null}
            {hiddenLiquor > 0 ? (
              <p className="mt-6 text-sm text-slate-600">
                {hiddenLiquor === 1 ? "1 liquor item is" : `${hiddenLiquor} liquor items are`}{" "}
                hidden.{" "}
                <Link
                  href={`/search?q=${encodeURIComponent(query)}&liquor=1`}
                  className="font-semibold text-lethela-primary underline-offset-2 hover:underline"
                >
                  Show 18+ items
                </Link>
              </p>
            ) : null}
            {categories.length > 0 ? (
              <div className="mt-8 flex flex-wrap items-center gap-2">
                <span className="text-sm text-slate-500">Browse:</span>
                {categories.map((category) => (
                  <Link
                    key={category.id}
                    href={category.href || "/search"}
                    className="rounded-full bg-slate-100 px-3 py-1.5 text-sm font-semibold text-slate-900 hover:bg-slate-200"
                  >
                    {category.title}
                  </Link>
                ))}
              </div>
            ) : null}
          </>
        )}
      </section>

      <Footer />
    </main>
  );
}
