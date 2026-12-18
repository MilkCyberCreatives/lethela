"use client";

import Image from "next/image";
import Link from "next/link";
import MealPreferenceControls from "@/components/MealPreferenceControls";
import { Button } from "@/components/ui/button";
import { pushEcommerceEvent, trackVisitorEvent } from "@/lib/visitor";
import { productBlurb } from "@/lib/product-text";
import { productFacts } from "@/lib/product-facts";
import { useCart } from "@/store/cart";
import PriceTag, { PackBadge, SpecialBadge } from "@/components/PriceTag";

export type ProductLite = {
  id: string;
  name: string;
  priceCents: number;
  /** The usual customer price while a special is running, shown crossed out. */
  wasPriceCents?: number | null;
  discountPct?: number | null;
  image?: string | null;
  isAlcohol?: boolean;
  vendor?: {
    id: string;
    name: string | null;
    slug?: string | null;
    deliveryFee?: number | null;
  } | null;
  description?: string | null;
  category?: string | null;
};

export default function ProductCard({
  p,
  showMealPreference = true,
  actionOnly = false,
  variant = "default",
}: {
  p: ProductLite;
  showMealPreference?: boolean;
  /** Only the add-to-cart button, for pages that already show the product. */
  actionOnly?: boolean;
  /** "store": on a store's own page, so no store name, ratings or meal controls. */
  variant?: "default" | "store";
}) {
  const add = useCart((state) => state.add);

  const vendorId = p.vendor?.id || "unknown-vendor";
  const vendorSlug = p.vendor?.slug || "unknown-vendor";
  // A pack or case always says so on the card, so nobody mistakes a case price for one bottle.
  const facts = productFacts(p);
  const blurb = facts.packCount
    ? facts.summary
    : productBlurb(p.description, p.vendor?.name) || facts.summary;

  const addToCart = () => {
    add(
      {
        itemId: p.id,
        vendorId,
        vendorSlug,
        deliveryFeeCents: p.vendor?.deliveryFee ?? null,
        name: p.name,
        priceCents: p.priceCents,
        wasPriceCents: p.wasPriceCents ?? null,
        image: p.image || undefined,
        isAlcohol: Boolean(p.isAlcohol),
      },
      1,
    );
    void trackVisitorEvent({
      type: "product_add",
      productId: p.id,
      vendorId,
      vendorSlug,
      meta: {
        name: p.name,
        category: p.category || null,
        vendorName: p.vendor?.name || null,
      },
    });
    pushEcommerceEvent("add_to_cart", {
      currency: "ZAR",
      value: p.priceCents / 100,
      items: [
        {
          item_id: p.id,
          item_name: p.name,
          item_brand: p.vendor?.name || undefined,
          item_category: p.category || undefined,
          item_variant: p.vendor?.slug || undefined,
          price: p.priceCents / 100,
          quantity: 1,
        },
      ],
    });
  };

  if (actionOnly) {
    return (
      <Button
        className="press min-h-12 w-full bg-lethela-primary text-base hover:opacity-95"
        onClick={addToCart}
      >
        Add to cart
      </Button>
    );
  }

  if (variant === "store") {
    return (
      <div className="lift-card group flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0c1035]">
        <Link
          href={`/products/${encodeURIComponent(p.id)}`}
          className="photo-link relative block aspect-square w-full overflow-hidden bg-white"
        >
          {p.image ? (
            <Image
              src={p.image}
              alt={p.name}
              fill
              sizes="(min-width:1280px) 22vw, (min-width:768px) 30vw, 48vw"
              className="card-photo object-contain p-4"
            />
          ) : (
            <span aria-hidden="true" className="grid h-full place-items-center">
              <span className="grid h-14 w-14 place-items-center rounded-full bg-slate-100 text-xl font-bold text-slate-400">
                {p.name.trim().charAt(0).toUpperCase()}
              </span>
            </span>
          )}
          {p.isAlcohol ? (
            <span className="absolute left-2 top-2 rounded-full bg-lethela-secondary/85 px-2 py-0.5 text-[10px] font-semibold text-white">
              18+
            </span>
          ) : null}
          {p.wasPriceCents ? <SpecialBadge discountPct={p.discountPct} /> : null}
          {p.image ? <PackBadge count={facts.packCount} /> : null}
        </Link>
        <div className="flex flex-1 flex-col p-3 sm:p-4">
          <h3 className="line-clamp-2 min-h-[2.5rem] text-sm font-semibold leading-5 sm:text-[15px]">
            <Link
              href={`/products/${encodeURIComponent(p.id)}`}
              className="hover:text-lethela-primary-bright"
            >
              {p.name}
            </Link>
          </h3>
          {blurb ? <p className="mt-1 line-clamp-1 text-xs text-white/55">{blurb}</p> : null}
          <div className="mt-auto flex items-center justify-between gap-2 pt-3">
            <PriceTag
              priceCents={p.priceCents}
              wasPriceCents={p.wasPriceCents}
              className="text-base font-bold"
            />
            <Button
              className="press h-9 rounded-full bg-lethela-primary px-4 text-sm hover:opacity-95"
              onClick={addToCart}
              aria-label={`Add to cart: ${p.name}`}
            >
              Add
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="lift-card group overflow-hidden rounded-2xl border border-white/10 bg-lethela-secondary">
      {p.image ? (
        <Link
          href={`/products/${encodeURIComponent(p.id)}`}
          className="photo-link relative block h-56 w-full overflow-hidden bg-white"
        >
          <Image
            src={p.image}
            alt={p.name}
            fill
            sizes="(min-width:1024px) 33vw, (min-width:640px) 50vw, 100vw"
            className="card-photo object-contain p-2"
          />
          <PackBadge count={facts.packCount} />
        </Link>
      ) : (
        <div className="h-40 w-full bg-white/10" />
      )}
      <div className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="truncate font-semibold">
              <Link
                href={`/products/${encodeURIComponent(p.id)}`}
                className="hover:text-lethela-primary"
              >
                {p.name}
              </Link>
            </h3>
            <p className="truncate text-xs text-white/70">
              {p.vendor?.name ? `${p.vendor.name} • ` : ""}
              <PriceTag priceCents={p.priceCents} wasPriceCents={p.wasPriceCents} />
            </p>
          </div>
          {p.isAlcohol ? (
            <span className="rounded bg-white/10 px-2 py-1 text-[10px]">Liquor 18+</span>
          ) : null}
        </div>

        {blurb ? <p className="mt-2 line-clamp-2 text-xs text-white/70">{blurb}</p> : null}

        {showMealPreference ? (
          <div className="mt-3 flex flex-col items-start gap-2">
            <span className="text-[11px] text-white/55">Save or rate this meal</span>
            <MealPreferenceControls itemId={p.id} compact />
          </div>
        ) : null}

        <div className="mt-3">
          <Button
            className="press min-h-11 w-full bg-lethela-primary hover:opacity-95"
            onClick={addToCart}
          >
            Add to cart
          </Button>
        </div>
      </div>
    </div>
  );
}
