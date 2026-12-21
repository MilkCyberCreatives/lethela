"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShoppingBag, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { useCart } from "@/store/cart";
import { readPreferredLocation } from "@/lib/location-preference";
import {
  DEFAULT_DELIVERY_FEE_CENTS,
  EXTRA_DELIVERY_FEE_PER_KM_CENTS,
  INCLUDED_DELIVERY_RADIUS_KM,
  PUBLIC_DELIVERY_WORDING,
  minimumOrderShortfallCents,
  PUBLIC_PRICE_WORDING,
} from "@/lib/pricing";
import { useUIStore } from "@/store/ui";
import { trackWhatsAppClick } from "@/lib/visitor";
import { buildWhatsAppOrderLink } from "@/lib/whatsapp-order";
import { ORDERING_PAUSED_MESSAGE, isOrderingPaused } from "@/lib/ordering";
import CartSuggestions from "@/components/cart/CartSuggestions";
import { useCartPriceSync } from "@/components/cart/useCartPriceSync";
import { productFacts } from "@/lib/product-facts";

function packLine(item: { name: string; priceCents: number }) {
  const facts = productFacts(item);
  return facts.packCount ? `pack of ${facts.packCount}` : null;
}

export default function CartDrawer() {
  // Checkout already shows the order, so the floating cart bar would only cover the form.
  const onCheckout = usePathname().startsWith("/checkout");
  const orderingPaused = isOrderingPaused();
  const open = useUIStore((state) => state.cartOpen);
  const openCart = useUIStore((state) => state.openCart);
  const closeCart = useUIStore((state) => state.closeCart);
  const items = useCart((state) => state.items);
  const inc = useCart((state) => state.inc);
  const dec = useCart((state) => state.dec);
  const remove = useCart((state) => state.remove);
  const clear = useCart((state) => state.clear);
  const cartSubtotal = useCart((state) => state.subtotal());
  const [mounted, setMounted] = useState(false);
  const [deliveryQuote, setDeliveryQuote] = useState({
    baseFeeCents: DEFAULT_DELIVERY_FEE_CENTS,
    deliveryCents: DEFAULT_DELIVERY_FEE_CENTS,
    distanceKm: null as number | null,
    manualQuoteRequired: false,
    includedRadiusKm: INCLUDED_DELIVERY_RADIUS_KM,
    extraPerKmCents: EXTRA_DELIVERY_FEE_PER_KM_CENTS,
  });
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [preferredLocation, setPreferredLocation] =
    useState<ReturnType<typeof readPreferredLocation>>(null);
  const visibleItems = useMemo(() => (mounted ? items : []), [items, mounted]);
  const subtotal = mounted ? cartSubtotal : 0;
  const destinationSuburb = preferredLocation?.label || "Klipfontein View, Midrand";

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;

    const syncLocation = () => {
      setPreferredLocation(readPreferredLocation());
    };

    syncLocation();
    window.addEventListener("lethela:location-changed", syncLocation);
    window.addEventListener("storage", syncLocation);
    window.addEventListener("focus", syncLocation);
    document.addEventListener("visibilitychange", syncLocation);

    return () => {
      window.removeEventListener("lethela:location-changed", syncLocation);
      window.removeEventListener("storage", syncLocation);
      window.removeEventListener("focus", syncLocation);
      document.removeEventListener("visibilitychange", syncLocation);
    };
  }, [mounted, open]);

  useEffect(() => {
    if (!mounted) return;

    const vendorId = visibleItems[0]?.vendorId;
    if (!vendorId) {
      setDeliveryQuote({
        baseFeeCents: DEFAULT_DELIVERY_FEE_CENTS,
        deliveryCents: DEFAULT_DELIVERY_FEE_CENTS,
        distanceKm: null,
        manualQuoteRequired: false,
        includedRadiusKm: INCLUDED_DELIVERY_RADIUS_KM,
        extraPerKmCents: EXTRA_DELIVERY_FEE_PER_KM_CENTS,
      });
      return;
    }

    const controller = new AbortController();
    const timeoutId = window.setTimeout(async () => {
      setQuoteLoading(true);
      try {
        const params = new URLSearchParams({
          vendorId,
          destinationSuburb,
        });
        if (preferredLocation?.lat != null && preferredLocation?.lng != null) {
          params.set("destinationLat", String(preferredLocation.lat));
          params.set("destinationLng", String(preferredLocation.lng));
        }
        const response = await fetch(`/api/checkout/delivery-quote?${params.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const json = await response.json();
        if (!response.ok || !json.ok) {
          return;
        }
        setDeliveryQuote({
          baseFeeCents: Number(json.baseFeeCents ?? DEFAULT_DELIVERY_FEE_CENTS),
          deliveryCents: Number(json.deliveryCents ?? DEFAULT_DELIVERY_FEE_CENTS),
          distanceKm: typeof json.distanceKm === "number" ? json.distanceKm : null,
          manualQuoteRequired: Boolean(json.manualQuoteRequired),
          includedRadiusKm: Number(json.includedRadiusKm ?? INCLUDED_DELIVERY_RADIUS_KM),
          extraPerKmCents: Number(json.extraPerKmCents ?? EXTRA_DELIVERY_FEE_PER_KM_CENTS),
        });
      } catch (quoteError: unknown) {
        if (quoteError instanceof Error && quoteError.name === "AbortError") {
          return;
        }
      } finally {
        setQuoteLoading(false);
      }
    }, 250);

    return () => {
      controller.abort();
      window.clearTimeout(timeoutId);
    };
  }, [destinationSuburb, mounted, preferredLocation, visibleItems]);

  const hasItems = visibleItems.length > 0;
  const delivery = hasItems ? deliveryQuote.deliveryCents : 0;
  const shortfall = minimumOrderShortfallCents(hasItems ? subtotal : 0);
  useCartPriceSync(mounted);
  const total = subtotal + delivery;
  const whatsappLink = hasItems
    ? buildWhatsAppOrderLink({
        items: visibleItems.map((item) => ({
          name: item.name,
          qty: item.qty,
          priceCents: item.priceCents,
        })),
        subtotalCents: subtotal,
        deliveryCents: delivery,
        totalCents: total,
        destinationSuburb,
        deliveryAddress: destinationSuburb,
        vendorSlug: visibleItems[0]?.vendorSlug || null,
      })
    : "#";

  return (
    <>
      {mounted && hasItems && !open && !onCheckout ? (
        <div className="mobile-cart-bar fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-[70] rounded-2xl border border-slate-200 bg-slate-950/95 p-3 text-white shadow-2xl md:hidden">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={openCart}
              className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left"
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-lethela-primary text-white">
                <ShoppingBag className="h-5 w-5" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold">
                  View cart · {visibleItems.length} item{visibleItems.length === 1 ? "" : "s"} · R
                  {(total / 100).toFixed(2)}
                </span>
                <span className="block text-xs text-slate-600">
                  {orderingPaused ? "Review your items" : "Checkout or send via WhatsApp"}
                </span>
              </span>
            </button>
            {orderingPaused ? null : (
              <Link
                href="/checkout"
                className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-lethela-primary px-4 py-2 text-sm font-semibold text-white"
              >
                Checkout
              </Link>
            )}
          </div>
        </div>
      ) : null}

      {open ? (
        <div className="fixed inset-0 z-[98] bg-black/60" aria-hidden onClick={closeCart} />
      ) : null}

      <div
        className={`fixed right-0 top-0 z-[99] flex h-dvh w-full max-w-md transform flex-col overflow-hidden border-l border-slate-200 bg-white text-slate-900 transition-transform ${
          open ? "translate-x-0" : "translate-x-full"
        }`}
        role="dialog"
        aria-label="Shopping cart"
        aria-modal="true"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 p-4">
          <h2 className="text-lg font-semibold">Your cart</h2>
          <button
            type="button"
            aria-label="Close cart"
            className="grid h-11 w-11 place-items-center rounded-md p-0 hover:bg-slate-100"
            onClick={closeCart}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          {!hasItems ? (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-600">
              No items in cart yet. Add an item from an approved vendor to start an order.
            </div>
          ) : (
            visibleItems.map((item) => (
              <div
                key={item.itemId}
                className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3"
              >
                {item.image ? (
                  <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded bg-white">
                    <Image
                      src={item.image}
                      alt={item.name}
                      fill
                      sizes="64px"
                      className="object-contain p-1"
                    />
                  </div>
                ) : (
                  <div className="h-16 w-16 shrink-0 rounded bg-slate-100" />
                )}

                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="break-words font-medium">{item.name}</div>
                      <div className="text-xs text-slate-600">
                        R {(item.priceCents / 100).toFixed(2)}
                        {packLine(item) ? ` · ${packLine(item)}` : ""}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="min-h-10 shrink-0 px-1 text-xs underline"
                      onClick={() => remove(item.itemId)}
                    >
                      Remove
                    </button>
                  </div>

                  <div className="mt-2 inline-flex items-center gap-2">
                    <button
                      type="button"
                      className="h-10 w-10 rounded border border-slate-200"
                      onClick={() => dec(item.itemId)}
                      aria-label="Decrease quantity"
                    >
                      -
                    </button>
                    <span className="min-w-5 text-center text-sm">{item.qty}</span>
                    <button
                      type="button"
                      className="h-10 w-10 rounded border border-slate-200"
                      onClick={() => inc(item.itemId)}
                      aria-label="Increase quantity"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="max-h-[48dvh] shrink-0 overflow-y-auto border-t border-slate-200 bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="space-y-1 text-sm">
            <div className="flex items-center justify-between text-slate-700">
              <span>Subtotal</span>
              <span>R {(subtotal / 100).toFixed(2)}</span>
            </div>
            {hasItems ? (
              <>
                <div className="flex items-center justify-between text-slate-700">
                  <span>
                    Delivery
                    {deliveryQuote.distanceKm != null && deliveryQuote.distanceKm >= 0.1
                      ? ` (${deliveryQuote.distanceKm.toFixed(1)} km)`
                      : ""}
                  </span>
                  <span>R {(delivery / 100).toFixed(2)}</span>
                </div>
                <div className="text-xs text-slate-500">
                  {quoteLoading
                    ? "Refreshing delivery quote..."
                    : deliveryQuote.manualQuoteRequired
                      ? "This address is outside the current delivery zone. Use WhatsApp for a manual quote."
                      : PUBLIC_DELIVERY_WORDING}
                </div>
              </>
            ) : (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                Delivery will be calculated once you add items and enter your address.
              </div>
            )}
            {hasItems ? (
              <>
                <div className="text-xs text-slate-500">{PUBLIC_PRICE_WORDING}</div>
                {shortfall > 0 ? (
                  <p className="rounded-lg border border-amber-200/25 bg-amber-300/10 px-3 py-2 text-xs text-amber-50">
                    Add R {(shortfall / 100).toFixed(2)} more to reach the minimum order.
                  </p>
                ) : null}
                <CartSuggestions shortfallCents={shortfall} />
              </>
            ) : null}
            <div className="flex items-center justify-between font-semibold">
              <span>Total</span>
              <span>R {(total / 100).toFixed(2)}</span>
            </div>
          </div>

          {orderingPaused ? (
            <p className="mt-3 rounded-lg border border-amber-200/25 bg-amber-300/10 px-3 py-2 text-sm text-amber-50">
              {ORDERING_PAUSED_MESSAGE}
            </p>
          ) : null}
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            {hasItems && !orderingPaused && shortfall === 0 ? (
              <Button asChild className="min-h-11 bg-lethela-primary">
                <Link href="/checkout" onClick={closeCart}>
                  Checkout
                </Link>
              </Button>
            ) : (
              <Button className="min-h-11 bg-slate-100 text-slate-900" disabled>
                Checkout
              </Button>
            )}
            {hasItems && !orderingPaused ? (
              <Button
                asChild
                variant="outline"
                className="min-h-11 border-slate-200 text-slate-900"
              >
                <a
                  href={whatsappLink}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => {
                    trackWhatsAppClick("cart_drawer", { item_count: visibleItems.length });
                    closeCart();
                  }}
                >
                  WhatsApp order
                </a>
              </Button>
            ) : (
              <Button
                variant="outline"
                className="min-h-11 border-slate-200 text-slate-900"
                disabled
              >
                WhatsApp order
              </Button>
            )}
            <Button
              variant="outline"
              className="min-h-11 border-slate-200 text-slate-900"
              onClick={clear}
              disabled={visibleItems.length === 0}
            >
              Clear
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}
