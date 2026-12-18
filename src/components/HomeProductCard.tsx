"use client";

import Image from "next/image";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import type { ProductLite } from "@/components/ProductCard";
import { pushEcommerceEvent, trackVisitorEvent } from "@/lib/visitor";
import { useCart } from "@/store/cart";
import PriceTag, { PackBadge, SpecialBadge } from "@/components/PriceTag";
import { productFacts } from "@/lib/product-facts";

type ProductVendor = ProductLite["vendor"] & {
  suburb?: string | null;
  township?: string | null;
  city?: string | null;
};

export default function HomeProductCard({ product }: { product: ProductLite }) {
  const add = useCart((state) => state.add);
  const vendor = product.vendor as ProductVendor;
  const vendorId = vendor?.id || "unknown-vendor";
  const vendorSlug = vendor?.slug || "unknown-vendor";
  const area = vendor?.township || vendor?.suburb || vendor?.city || "Nearby";

  return (
    <article className="lift-card group snap-start overflow-hidden rounded-xl border border-white/10 bg-white/[0.045] hover:border-lethela-primary/50">
      <Link
        href={`/products/${encodeURIComponent(product.id)}`}
        className={`photo-link relative block aspect-square w-full overflow-hidden ${product.image ? "bg-white" : "bg-white/10"}`}
      >
        {product.image ? (
          <Image
            src={product.image}
            alt={product.name}
            fill
            sizes="(min-width:1024px) 25vw, (min-width:640px) 50vw, 100vw"
            className="card-photo object-contain p-2"
          />
        ) : null}
        {product.wasPriceCents ? <SpecialBadge discountPct={product.discountPct} /> : null}
        {product.image ? <PackBadge count={productFacts(product).packCount} /> : null}
      </Link>
      <div className="p-4">
        <div className="min-w-0">
          <h3 className="truncate text-base font-semibold">
            <Link
              href={`/products/${encodeURIComponent(product.id)}`}
              className="hover:text-lethela-primary"
            >
              {product.name}
            </Link>
          </h3>
          <p className="mt-1 text-sm font-semibold text-white">
            <PriceTag priceCents={product.priceCents} wasPriceCents={product.wasPriceCents} />
          </p>
          <p className="mt-2 truncate text-xs text-white/65">
            {vendor?.name || "Lethela vendor"}
            <span className="text-white/45"> · {area}</span>
          </p>
        </div>

        <Button
          className="press mt-4 min-h-11 w-full rounded-md bg-lethela-primary text-sm font-semibold text-white hover:opacity-95"
          onClick={() => {
            add(
              {
                itemId: product.id,
                vendorId,
                vendorSlug,
                deliveryFeeCents: vendor?.deliveryFee ?? null,
                name: product.name,
                priceCents: product.priceCents,
                wasPriceCents: product.wasPriceCents ?? null,
                image: product.image || undefined,
                isAlcohol: Boolean(product.isAlcohol),
              },
              1,
            );
            void trackVisitorEvent({
              type: "product_add",
              productId: product.id,
              vendorId,
              vendorSlug,
              meta: {
                name: product.name,
                category: product.category || null,
                vendorName: vendor?.name || null,
              },
            });
            pushEcommerceEvent("add_to_cart", {
              currency: "ZAR",
              value: product.priceCents / 100,
              items: [
                {
                  item_id: product.id,
                  item_name: product.name,
                  item_brand: vendor?.name || undefined,
                  item_category: product.category || undefined,
                  item_variant: vendor?.slug || undefined,
                  price: product.priceCents / 100,
                  quantity: 1,
                },
              ],
            });
          }}
        >
          Add
        </Button>
      </div>
    </article>
  );
}
