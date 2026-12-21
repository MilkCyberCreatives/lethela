"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Check, Plus } from "lucide-react";
import type { ProductLite } from "@/components/ProductCard";
import { useAddProductToCart } from "@/components/HomeProductCard";
import PriceTag, { PackBadge, SpecialBadge } from "@/components/PriceTag";
import { productFacts } from "@/lib/product-facts";

/**
 * A compact delivery-app product tile: photo, a round "+" to add straight to the cart, then name,
 * price and store. Used on the light home feed.
 */
export default function FeedProductTile({ product }: { product: ProductLite }) {
  const addToCart = useAddProductToCart(product);
  const [added, setAdded] = useState(false);
  const href = `/products/${encodeURIComponent(product.id)}`;

  return (
    <article className="product-tile group snap-start">
      <div className="relative">
        <Link
          href={href}
          className="product-tile-photo relative block aspect-square w-full overflow-hidden rounded-xl bg-slate-100"
        >
          {product.image ? (
            <Image
              src={product.image}
              alt={product.name}
              fill
              sizes="(min-width:1280px) 16vw, (min-width:1024px) 20vw, (min-width:640px) 28vw, 44vw"
              className="card-photo object-contain p-3 mix-blend-multiply"
            />
          ) : null}
          {product.wasPriceCents ? <SpecialBadge discountPct={product.discountPct} /> : null}
          {product.image ? <PackBadge count={productFacts(product).packCount} /> : null}
        </Link>
        <button
          type="button"
          aria-label={`Add ${product.name} to cart`}
          title="Add to cart"
          onClick={() => {
            addToCart();
            setAdded(true);
            window.setTimeout(() => setAdded(false), 1400);
          }}
          className="press absolute bottom-2 right-2 grid h-11 w-11 place-items-center rounded-full bg-white text-slate-900 shadow-[0_2px_8px_rgba(0,0,0,0.18)] ring-1 ring-black/5 transition-colors group-hover:bg-lethela-primary group-hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-lethela-primary"
        >
          {added ? (
            <Check className="h-5 w-5 text-emerald-600" aria-hidden="true" />
          ) : (
            <Plus className="h-5 w-5" aria-hidden="true" strokeWidth={2.5} />
          )}
        </button>
      </div>
      <div className="mt-2 min-w-0">
        <h3 className="line-clamp-2 text-[15px] font-medium leading-snug text-slate-900">
          <Link href={href} className="group-hover:text-lethela-primary">
            {product.name}
          </Link>
        </h3>
        <p className="mt-0.5 text-sm font-semibold text-slate-900">
          <PriceTag priceCents={product.priceCents} wasPriceCents={product.wasPriceCents} />
        </p>
        {product.vendor?.name ? (
          <p className="mt-0.5 truncate text-xs text-slate-500">{product.vendor.name}</p>
        ) : null}
      </div>
    </article>
  );
}
