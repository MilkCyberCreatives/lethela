import Link from "next/link";
import {
  ArrowRight,
  Coffee,
  Drumstick,
  Flame,
  Martini,
  ShoppingBasket,
  Sandwich,
  Utensils,
} from "lucide-react";
import { categoryToSlug } from "@/lib/categories";
import { stockedFirst } from "@/lib/stocked-categories";

const CATEGORIES = [
  { label: "Kota", category: "Kota", icon: Utensils },
  { label: "Chicken", category: "Chicken", icon: Drumstick },
  { label: "Groceries", category: "Groceries", icon: ShoppingBasket },
  { label: "Burgers", category: "Burger", icon: Sandwich },
  { label: "Braai", category: "Braai", icon: Flame },
  { label: "Breakfast", category: "Breakfast", icon: Coffee },
  { label: "Drinks", category: "Drinks", icon: Coffee },
  { label: "Snacks", category: "Snacks", icon: ShoppingBasket },
  { label: "Liquor", category: "Liquor", icon: Martini, badge: "18+" },
];

// Delivery-app category strip: round icons with a label, one swipeable row on phones. Categories
// with something to buy come first, so the first tap does not land on an empty page.
export default function CategoryCarousel({ stocked = null }: { stocked?: Set<string> | null }) {
  return (
    <section id="popular-categories" aria-labelledby="popular-categories-title">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id="popular-categories-title" className="text-xl font-bold text-slate-900 sm:text-2xl">
          Featured categories
        </h2>
        <Link
          href="/categories"
          className="inline-flex min-h-11 items-center rounded-full bg-slate-100 px-4 text-sm font-semibold text-slate-900 transition hover:bg-slate-200"
        >
          See all
          <ArrowRight className="ml-1.5 h-4 w-4" aria-hidden="true" />
        </Link>
      </div>

      <ul className="no-scrollbar -mx-4 flex snap-x gap-1 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0 lg:justify-between">
        {stockedFirst(CATEGORIES, (item) => item.category, stocked).map((item) => {
          const Icon = item.icon;
          return (
            <li key={item.label} className="shrink-0 snap-start">
              <Link
                href={`/categories/${categoryToSlug(item.category)}`}
                className="group flex w-[4.75rem] flex-col items-center gap-1.5 rounded-xl py-2 text-slate-900 transition hover:bg-slate-50 sm:w-[5.5rem]"
              >
                <span className="grid h-14 w-14 place-items-center rounded-full bg-lethela-primary/[0.08] text-lethela-primary transition group-hover:bg-lethela-primary group-hover:text-white sm:h-16 sm:w-16">
                  <Icon className="h-6 w-6 sm:h-7 sm:w-7" aria-hidden strokeWidth={2} />
                </span>
                <span className="flex items-center gap-1 text-center text-xs font-semibold sm:text-sm">
                  {item.label}
                  {item.badge ? (
                    <span className="rounded-full bg-slate-900 px-1.5 text-[10px] font-semibold leading-4 text-white">
                      {item.badge}
                    </span>
                  ) : null}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
