import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Drumstick, ShoppingBasket, Store } from "lucide-react";
import Footer from "@/components/Footer";
import MainHeader from "@/components/MainHeader";
import { CATEGORY_CONTENT, TOWNSHIP_CATEGORIES, categoryToSlug } from "@/lib/categories";
import { buildPageMetadata } from "@/lib/seo";
import { getStockedCategories, stockedFirst } from "@/lib/stocked-categories";

export const metadata: Metadata = buildPageMetadata({
  title: "Township Marketplace Categories",
  description:
    "Browse kota, chicken, groceries, fashion, beauty, electronics, hardware and everyday township marketplace categories on Lethela.",
  path: "/categories",
});

export const revalidate = 3600;

export default async function CategoriesPage() {
  const stocked = await getStockedCategories();
  const categories = stockedFirst(TOWNSHIP_CATEGORIES, (category) => category, stocked);

  return (
    <main className="min-h-screen bg-white text-slate-900">
      <MainHeader />
      <section className="container py-10 md:py-16">
        <h1 className="max-w-3xl text-3xl font-bold tracking-tight md:text-5xl">
          Food first. Everything else close behind.
        </h1>
        <p className="mt-4 max-w-2xl text-sm leading-7 text-slate-600 md:text-base">
          Find township favourites and everyday essentials from nearby independent businesses.
        </p>

        <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((category) => {
            const empty = stocked !== null && !stocked.has(category);
            const Icon =
              category === "Kota"
                ? Store
                : category === "Chicken"
                  ? Drumstick
                  : TOWNSHIP_CATEGORIES.indexOf(category) < 13
                    ? ShoppingBasket
                    : Store;
            return (
              <Link
                key={category}
                href={`/categories/${categoryToSlug(category)}`}
                className={`group flex min-h-32 items-start gap-4 rounded-2xl border p-5 transition hover:border-lethela-primary ${
                  category === "Kota" || category === "Chicken"
                    ? "border-lethela-primary/40 bg-lethela-primary/10"
                    : "border-slate-200 bg-slate-50"
                }`}
              >
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-lethela-primary text-white">
                  <Icon className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-3 font-semibold">
                    {category}
                    <ArrowRight className="h-4 w-4 shrink-0 transition group-hover:translate-x-1" />
                  </span>
                  <span className="mt-2 line-clamp-2 block text-sm leading-6 text-slate-600">
                    {CATEGORY_CONTENT[category].intro}
                  </span>
                  {empty ? (
                    <span className="mt-2 block text-xs font-medium text-slate-500">
                      No shop lists this right now
                    </span>
                  ) : null}
                </span>
              </Link>
            );
          })}
        </div>
      </section>
      <Footer />
    </main>
  );
}
