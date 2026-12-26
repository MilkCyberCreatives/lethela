// /src/app/checkout/page.tsx
"use client";

import {
  OUTSIDE_AREA_MESSAGE,
  describeDeviceLocation,
  deviceLocationMessage,
  locateDevice,
} from "@/lib/device-location";
import { ORDERING_PAUSED_MESSAGE, isOrderingPausedFor } from "@/lib/ordering";
import { checkoutKeyFor, type CheckoutKey } from "@/lib/checkout-key";
import { useCart } from "@/store/cart";
import { formatZAR } from "@/lib/format";
import {
  DEFAULT_DELIVERY_FEE_CENTS,
  EXTRA_DELIVERY_FEE_PER_KM_CENTS,
  INCLUDED_DELIVERY_RADIUS_KM,
  PUBLIC_DELIVERY_WORDING,
  minimumOrderShortfallCents,
  PUBLIC_PRICE_WORDING,
} from "@/lib/pricing";
import { buildWhatsAppSupportLink } from "@/lib/support";
import Link from "next/link";
import Footer from "@/components/Footer";
import MainHeader from "@/components/MainHeader";
import { Button } from "@/components/ui/button";
import { useEffect, useMemo, useRef, useState } from "react";
import { persistPreferredLocation, readPreferredLocation } from "@/lib/location-preference";
import { pushEcommerceEvent } from "@/lib/visitor";
import { Navigation } from "lucide-react";
import { useSession } from "next-auth/react";
import {
  clearCheckoutDetails,
  hasDoorDetails,
  readCheckoutDetails,
  saveCheckoutDetails,
} from "@/lib/checkout-details";
import CartSuggestions from "@/components/cart/CartSuggestions";
import { useCartPriceSync } from "@/components/cart/useCartPriceSync";
import { productFacts } from "@/lib/product-facts";

const isOzowSandbox = process.env.NEXT_PUBLIC_OZOW_IS_TEST === "true";

type DistanceSource = "ROAD" | "ESTIMATED" | null;
type PaymentOptions = { online: boolean };

export default function CheckoutPage() {
  const items = useCart((s) => s.items);
  const subtotal = useCart((s) => s.subtotal());
  const checkoutTrackedRef = useRef("");
  const checkoutKeyRef = useRef<CheckoutKey | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [destinationSuburb, setDestinationSuburb] = useState(
    () => readPreferredLocation()?.label || "Klipfontein View, Midrand",
  );
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [standNumber, setStandNumber] = useState("");
  const [streetSection, setStreetSection] = useState("");
  const [landmark, setLandmark] = useState("");
  const [deliveryNotes, setDeliveryNotes] = useState("");
  const [riderTipCents, setRiderTipCents] = useState(0);
  const [rememberDetails, setRememberDetails] = useState(true);
  const [usingSavedDetails, setUsingSavedDetails] = useState(false);
  const sessionState = useSession();
  const sessionStatus = sessionState?.status ?? "unauthenticated";
  const sessionRole = (sessionState?.data?.user as { role?: string } | undefined)?.role;
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [destinationPoint, setDestinationPoint] = useState<{ lat: number; lng: number } | null>(
    () => {
      const saved = readPreferredLocation();
      return saved?.lat != null && saved?.lng != null ? { lat: saved.lat, lng: saved.lng } : null;
    },
  );
  const [deliveryQuote, setDeliveryQuote] = useState({
    baseFeeCents: DEFAULT_DELIVERY_FEE_CENTS,
    deliveryCents: DEFAULT_DELIVERY_FEE_CENTS,
    distanceKm: null as number | null,
    distanceSource: null as DistanceSource,
    manualQuoteRequired: false,
    includedRadiusKm: INCLUDED_DELIVERY_RADIUS_KM,
    extraPerKmCents: EXTRA_DELIVERY_FEE_PER_KM_CENTS,
  });
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [paymentOptions, setPaymentOptions] = useState<PaymentOptions | null>(null);

  // Orders are paid online only; check Ozow is set up so the customer never presses a button
  // that fails.
  useEffect(() => {
    let cancelled = false;
    fetch("/api/checkout/payment-options", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((json) => {
        if (cancelled || !json?.ok) return;
        setPaymentOptions({ online: Boolean(json.online) });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  const [locationLoading, setLocationLoading] = useState(false);

  // Returning customers: fill the form from the last order on this device.
  useEffect(() => {
    const saved = readCheckoutDetails();
    if (!saved) return;
    setCustomerName(saved.customerName);
    setCustomerPhone(saved.customerPhone);
    setWhatsappNumber(saved.whatsappNumber);
    setStandNumber(saved.standNumber);
    setStreetSection(saved.streetSection);
    setLandmark(saved.landmark);
    setDeliveryNotes(saved.deliveryNotes);
    setUsingSavedDetails(true);
  }, []);

  // Signed-in customers: use the name and phone from their profile when the form has none.
  useEffect(() => {
    if (sessionStatus !== "authenticated") return;
    let cancelled = false;
    fetch("/api/me", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((json) => {
        if (cancelled || !json?.ok || !json.user) return;
        const profileName = typeof json.user.name === "string" ? json.user.name.trim() : "";
        const profilePhone = typeof json.user.phone === "string" ? json.user.phone.trim() : "";
        if (profileName) setCustomerName((current) => current || profileName);
        if (profilePhone) setCustomerPhone((current) => current || profilePhone);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [sessionStatus]);

  function rememberCheckoutDetails() {
    if (!rememberDetails) {
      clearCheckoutDetails();
      return;
    }
    saveCheckoutDetails({
      customerName,
      customerPhone,
      whatsappNumber,
      standNumber,
      streetSection,
      landmark,
      deliveryNotes,
    });
  }

  function forgetSavedDetails() {
    clearCheckoutDetails();
    setCustomerName("");
    setCustomerPhone("");
    setWhatsappNumber("");
    setStandNumber("");
    setStreetSection("");
    setLandmark("");
    setDeliveryNotes("");
    setUsingSavedDetails(false);
  }

  useEffect(() => {
    const vendorId = items[0]?.vendorId;
    if (!vendorId) {
      setQuoteError(null);
      setDeliveryQuote({
        baseFeeCents: DEFAULT_DELIVERY_FEE_CENTS,
        deliveryCents: DEFAULT_DELIVERY_FEE_CENTS,
        distanceKm: null,
        distanceSource: null,
        manualQuoteRequired: false,
        includedRadiusKm: INCLUDED_DELIVERY_RADIUS_KM,
        extraPerKmCents: EXTRA_DELIVERY_FEE_PER_KM_CENTS,
      });
      return;
    }

    const controller = new AbortController();
    const destination = destinationSuburb.trim() || "Klipfontein View, Midrand";
    const timeoutId = window.setTimeout(async () => {
      setQuoteLoading(true);
      setQuoteError(null);
      try {
        const params = new URLSearchParams({
          vendorId,
          destinationSuburb: destination,
        });
        if (destinationPoint) {
          params.set("destinationLat", String(destinationPoint.lat));
          params.set("destinationLng", String(destinationPoint.lng));
        }
        const response = await fetch(`/api/checkout/delivery-quote?${params.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const json = await response.json();
        if (!response.ok || !json.ok) {
          setQuoteError(
            typeof json?.error === "string"
              ? json.error
              : "We could not confirm the delivery quote. Review the address and try again.",
          );
          return;
        }
        // The server could not place this area (an unknown or misspelt suburb). Say so now,
        // rather than showing the minimum fee and refusing at Pay.
        if (json.destinationResolved === false) {
          setQuoteError(
            "We could not find that area. Tap Use my location, or type a nearby suburb or landmark.",
          );
          return;
        }
        setDeliveryQuote({
          baseFeeCents: Number(json.baseFeeCents ?? DEFAULT_DELIVERY_FEE_CENTS),
          deliveryCents: Number(json.deliveryCents ?? DEFAULT_DELIVERY_FEE_CENTS),
          distanceKm: typeof json.distanceKm === "number" ? json.distanceKm : null,
          distanceSource: json.distanceSource === "ROAD" ? "ROAD" : "ESTIMATED",
          manualQuoteRequired: Boolean(json.manualQuoteRequired),
          includedRadiusKm: Number(json.includedRadiusKm ?? INCLUDED_DELIVERY_RADIUS_KM),
          extraPerKmCents: Number(json.extraPerKmCents ?? EXTRA_DELIVERY_FEE_PER_KM_CENTS),
        });
      } catch (quoteFailure: unknown) {
        if (quoteFailure instanceof Error && quoteFailure.name === "AbortError") {
          return;
        }
        setQuoteError(
          "We could not refresh the delivery quote. Check your connection and try again.",
        );
      } finally {
        setQuoteLoading(false);
      }
    }, 250);

    return () => {
      controller.abort();
      window.clearTimeout(timeoutId);
    };
  }, [destinationPoint, destinationSuburb, items]);

  const hasItems = items.length > 0;
  const hasAlcohol = items.some((item) => item.isAlcohol);
  const onlineCheckoutAvailable = paymentOptions ? paymentOptions.online : true;
  const deliveryFee = hasItems ? deliveryQuote.deliveryCents : 0;
  const tipCents = hasItems ? Math.max(0, Math.round(riderTipCents)) : 0;
  const shortfall = minimumOrderShortfallCents(hasItems ? subtotal : 0);
  useCartPriceSync(hasItems);
  const total = subtotal + deliveryFee + tipCents;
  const contactDetailsComplete =
    customerName.trim().length >= 2 && customerPhone.trim().length >= 8;
  // A suburb alone does not get a rider to the door: ask for a stand, a street or a landmark.
  const addressComplete = hasDoorDetails({ standNumber, streetSection, landmark });
  const supportLink = useMemo(
    () =>
      buildWhatsAppSupportLink(
        "Hello Lethela, I need help with ordering or with availability in my area.",
      ),
    [],
  );
  useEffect(() => {
    if (items.length === 0 || deliveryQuote.manualQuoteRequired) return;
    const signature = JSON.stringify(
      items.map((item) => ({
        id: item.itemId,
        qty: item.qty,
        price: item.priceCents,
      })),
    );
    if (checkoutTrackedRef.current === signature) return;
    checkoutTrackedRef.current = signature;

    pushEcommerceEvent("begin_checkout", {
      currency: "ZAR",
      value: total / 100,
      items: items.map((item) => ({
        item_id: item.itemId,
        item_name: item.name,
        item_brand: item.vendorSlug,
        item_variant: item.vendorSlug,
        price: item.priceCents / 100,
        quantity: item.qty,
      })),
    });
  }, [deliveryQuote.manualQuoteRequired, items, total]);

  const orderingPaused = isOrderingPausedFor(sessionRole);
  const canPlaceOrder = onlineCheckoutAvailable && !orderingPaused;

  async function placeOrder() {
    if (items.length === 0) return;
    if (!canPlaceOrder) {
      setError(
        orderingPaused
          ? ORDERING_PAUSED_MESSAGE
          : "Online payment is not available right now. Please try again shortly.",
      );
      return;
    }
    if (hasAlcohol && !ageConfirmed) {
      setError("Confirm that you are 18 or older before paying for liquor.");
      return;
    }
    if (!addressComplete) {
      setError("Add your stand number, street or a landmark so the rider can find you.");
      return;
    }
    if (quoteError) {
      setError("Confirm the delivery quote before paying.");
      return;
    }
    const destination = destinationSuburb.trim() || "Klipfontein View, Midrand";
    setLoading(true);
    setError(null);
    try {
      rememberCheckoutDetails();
      persistPreferredLocation({
        label: destination,
        suburb: destination,
        lat: destinationPoint?.lat,
        lng: destinationPoint?.lng,
        source: destinationPoint ? "device" : "manual",
      });
      const vendorId = items[0].vendorId;
      const vendorSlug = items[0].vendorSlug;
      if (!vendorId || vendorId === "unknown-vendor") {
        setError("Cart has invalid vendor info. Please remove and add items again.");
        return;
      }
      const order = {
        vendorId,
        vendorSlug,
        destinationSuburb: destination,
        destinationLat: destinationPoint?.lat,
        destinationLng: destinationPoint?.lng,
        customerName,
        customerPhone,
        whatsappNumber,
        standNumber,
        streetSection,
        landmark,
        deliveryNotes,
        ageConfirmed,
        items: items.map((i) => ({
          itemId: i.itemId,
          name: i.name,
          priceCents: i.priceCents,
          qty: i.qty,
          image: i.image ?? null,
          isAlcohol: Boolean(i.isAlcohol),
        })),
        subtotalCents: subtotal,
        deliveryCents: deliveryFee,
        riderTipCents: tipCents,
        totalCents: total,
        paymentMethod: "OZOW",
      };
      checkoutKeyRef.current = checkoutKeyFor(checkoutKeyRef.current, order);
      const res = await fetch("/api/payments/ozow/create", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...order, checkoutKey: checkoutKeyRef.current.key }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        if (res.status >= 500) checkoutKeyRef.current = null;
        // Only a plain sentence can be shown; anything else falls back to a general message.
        setError(
          typeof json?.error === "string"
            ? json.error
            : "Please check your order details and try again.",
        );
        return;
      }
      window.location.href = json.redirectUrl;
    } catch {
      setError("Online checkout is not ready right now. Please try again shortly.");
    } finally {
      setLoading(false);
    }
  }

  function updateTipFromRand(value: string) {
    const number = Number(value.replace(",", "."));
    setRiderTipCents(Number.isFinite(number) ? Math.max(0, Math.round(number * 100)) : 0);
  }

  async function handleUseCurrentLocation() {
    setLocationLoading(true);
    setError(null);
    try {
      const located = await locateDevice();
      if (!located.ok) {
        setError(deviceLocationMessage(located.reason));
        return;
      }
      const area = await describeDeviceLocation(located.point);
      if (!area.inServiceArea) {
        setError(OUTSIDE_AREA_MESSAGE);
        return;
      }
      setDestinationPoint(located.point);
      setDestinationSuburb(area.label);
      persistPreferredLocation({
        label: area.label,
        suburb: area.suburb || area.label,
        city: area.city,
        ...located.point,
        source: "device",
        accuracyMeters: located.accuracyMeters ?? undefined,
      });
    } finally {
      setLocationLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <MainHeader />
      <main className="container py-10 md:py-14">
        <h1 className="text-2xl font-bold">Checkout</h1>
        {items.length === 0 ? (
          <div className="mt-5 max-w-xl rounded-2xl border border-slate-200 bg-slate-50 p-5">
            <h2 className="text-lg font-semibold">No items in your cart yet.</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Choose a shop and add something to your cart, then come back here to pay. If you
              can&apos;t find what you want, message us and we&apos;ll help.
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Button asChild className="bg-lethela-primary text-white">
                <Link href="/">Browse shops</Link>
              </Button>
              <Button
                asChild
                variant="outline"
                className="border-slate-300 text-slate-900 hover:border-slate-300"
              >
                <a href={supportLink} target="_blank" rel="noreferrer">
                  Get ordering help
                </a>
              </Button>
            </div>
          </div>
        ) : (
          <>
            {orderingPaused ? (
              <div
                role="status"
                className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
              >
                {ORDERING_PAUSED_MESSAGE}
              </div>
            ) : null}
            <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
              You can order as a guest. We only need your name, phone number and delivery details,
              and we keep them with your order so we can deliver it and help with future orders. You
              can create an account later if you like.
            </div>
            {usingSavedDetails ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-4 py-3 text-sm text-slate-700">
                <span>We filled in your details from your last order on this device.</span>
                <button
                  type="button"
                  onClick={forgetSavedDetails}
                  className="font-semibold text-slate-900 underline underline-offset-4"
                >
                  Clear details
                </button>
              </div>
            ) : null}
            <div className="mt-6 space-y-2 rounded-lg border border-slate-200 p-4">
              {items.map((i) => (
                <div key={i.itemId} className="flex items-center justify-between text-sm">
                  <div>
                    <div className="font-medium">{i.name}</div>
                    <div className="text-slate-500">
                      Qty {i.qty}
                      {productFacts(i).packCount ? ` · pack of ${productFacts(i).packCount}` : ""}
                    </div>
                  </div>
                  <div>{formatZAR(i.priceCents * i.qty)}</div>
                </div>
              ))}
            </div>

            <div className="mt-4 space-y-3 text-sm">
              <div className="grid gap-3 rounded-lg border border-slate-200 p-3 md:grid-cols-2">
                <div>
                  <label
                    htmlFor="checkout-customer-name"
                    className="mb-1 block text-xs text-slate-600"
                  >
                    Customer name
                  </label>
                  <input
                    id="checkout-customer-name"
                    maxLength={120}
                    className="w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm text-black"
                    value={customerName}
                    onChange={(event) => setCustomerName(event.target.value)}
                    placeholder="Your full name"
                    autoComplete="name"
                  />
                </div>
                <div>
                  <label htmlFor="checkout-phone" className="mb-1 block text-xs text-slate-600">
                    Phone number
                  </label>
                  <input
                    id="checkout-phone"
                    maxLength={40}
                    className="w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm text-black"
                    value={customerPhone}
                    onChange={(event) => setCustomerPhone(event.target.value)}
                    placeholder="072..."
                    autoComplete="tel"
                  />
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 p-3">
                <label htmlFor="checkout-area" className="mb-1 block text-xs text-slate-600">
                  Delivery suburb / area
                </label>
                <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
                  <input
                    id="checkout-area"
                    maxLength={140}
                    className="min-h-11 w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm text-black"
                    value={destinationSuburb}
                    onChange={(event) => {
                      setDestinationSuburb(event.target.value);
                      setDestinationPoint(null);
                    }}
                    placeholder="Klipfontein View, Midrand"
                    autoComplete="address-level2"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11 border-slate-300 text-slate-900"
                    onClick={() => void handleUseCurrentLocation()}
                    disabled={locationLoading}
                  >
                    <Navigation className="mr-2 h-4 w-4" />
                    {locationLoading ? "Locating..." : "Use my location"}
                  </Button>
                </div>
                <div className="mt-3 grid gap-3 md:grid-cols-3">
                  <div>
                    <label htmlFor="checkout-stand" className="mb-1 block text-xs text-slate-600">
                      Stand or house number
                    </label>
                    <input
                      id="checkout-stand"
                      aria-label="Stand or house number"
                      maxLength={120}
                      className="min-h-11 w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm text-black"
                      value={standNumber}
                      onChange={(event) => setStandNumber(event.target.value)}
                      placeholder="e.g. Stand 45"
                      autoComplete="address-line1"
                    />
                  </div>
                  <div>
                    <label htmlFor="checkout-street" className="mb-1 block text-xs text-slate-600">
                      Street, extension or section
                    </label>
                    <input
                      id="checkout-street"
                      aria-label="Street, extension or section"
                      maxLength={120}
                      className="min-h-11 w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm text-black"
                      value={streetSection}
                      onChange={(event) => setStreetSection(event.target.value)}
                      placeholder="e.g. Ext 2"
                      autoComplete="address-line2"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="checkout-landmark"
                      className="mb-1 block text-xs text-slate-600"
                    >
                      Nearby landmark
                    </label>
                    <input
                      id="checkout-landmark"
                      aria-label="Nearby landmark"
                      maxLength={180}
                      className="min-h-11 w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm text-black"
                      value={landmark}
                      onChange={(event) => setLandmark(event.target.value)}
                      placeholder="e.g. Blue gate by the tuck shop"
                    />
                  </div>
                </div>
                <p
                  className={`mt-2 text-xs ${addressComplete ? "text-slate-600" : "font-medium text-amber-800"}`}
                >
                  Fill in at least one of these so the rider can find your door.
                </p>
              </div>

              <details className="rounded-lg border border-slate-200 p-3">
                <summary className="cursor-pointer font-semibold text-slate-700">
                  {whatsappNumber || deliveryNotes
                    ? "WhatsApp number and notes"
                    : "Add a WhatsApp number or notes (optional)"}
                </summary>
                <div className="mt-4 grid gap-3 md:grid-cols-2">
                  <input
                    aria-label="WhatsApp number"
                    maxLength={40}
                    className="min-h-11 rounded border border-slate-300 bg-white px-3 py-2 text-sm text-black"
                    value={whatsappNumber}
                    onChange={(event) => setWhatsappNumber(event.target.value)}
                    placeholder="WhatsApp number (if different)"
                    autoComplete="tel"
                  />
                  <textarea
                    aria-label="Delivery notes"
                    maxLength={500}
                    className="min-h-20 rounded border border-slate-300 bg-white px-3 py-2 text-sm text-black md:col-span-2"
                    value={deliveryNotes}
                    onChange={(event) => setDeliveryNotes(event.target.value)}
                    placeholder="Gate colour, directions, or requests for the shop (e.g. no onions)"
                    rows={2}
                  />
                </div>
              </details>

              <label className="flex items-start gap-2 text-xs text-slate-600">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={rememberDetails}
                  onChange={(event) => setRememberDetails(event.target.checked)}
                />
                Remember my name, phone and delivery details on this device for my next order.
              </label>

              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>{formatZAR(subtotal)}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span>
                  Delivery
                  {deliveryQuote.distanceKm != null && deliveryQuote.distanceKm >= 0.1
                    ? ` (${deliveryQuote.distanceKm.toFixed(2)} ${deliveryQuote.distanceSource === "ROAD" ? "road km" : "estimated km"} from store)`
                    : ""}
                </span>
                <span>{formatZAR(deliveryFee)}</span>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold">Rider tip</div>
                    <p className="mt-1 text-xs text-slate-500">
                      The full tip goes to the assigned rider.
                    </p>
                  </div>
                  <input
                    className="w-24 rounded border border-slate-300 bg-white px-3 py-2 text-right text-sm text-black"
                    inputMode="decimal"
                    aria-label="Rider tip amount in rand"
                    value={(tipCents / 100).toFixed(2)}
                    onChange={(event) => updateTipFromRand(event.target.value)}
                  />
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {[0, 500, 1000, 1500, 2000].map((amount) => (
                    <button
                      key={amount}
                      type="button"
                      onClick={() => setRiderTipCents(amount)}
                      className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                        tipCents === amount
                          ? "border-lethela-primary bg-lethela-primary text-white"
                          : "border-slate-300 text-slate-700 hover:border-lethela-primary"
                      }`}
                    >
                      {amount === 0 ? "No tip" : formatZAR(amount)}
                    </button>
                  ))}
                </div>
              </div>
              <p className="text-xs text-slate-500">
                {quoteLoading
                  ? "Refreshing delivery quote..."
                  : quoteError
                    ? quoteError
                    : deliveryQuote.manualQuoteRequired
                      ? "Lethela does not deliver to this address yet."
                      : PUBLIC_DELIVERY_WORDING}
              </p>
              {hasItems ? (
                <div className="space-y-1">
                  <p className="text-xs text-slate-500">{PUBLIC_PRICE_WORDING}</p>
                  {shortfall > 0 ? (
                    <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      Add {formatZAR(shortfall)} more to reach the minimum order.
                    </p>
                  ) : null}
                  <CartSuggestions shortfallCents={shortfall} />
                </div>
              ) : null}
              <div className="flex justify-between text-base font-semibold">
                <span>Total</span>
                <span>{formatZAR(total)}</span>
              </div>
            </div>

            <p className="mt-4 rounded-lg border border-slate-200 p-3 text-xs text-slate-600">
              {orderingPaused
                ? ORDERING_PAUSED_MESSAGE
                : onlineCheckoutAvailable
                  ? "Pay securely online with Ozow instant EFT. All Lethela orders are paid online."
                  : "Online payment is being set up. Please check back shortly."}
            </p>

            {hasAlcohol ? (
              <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                <p>
                  Liquor is sold by licensed vendors only. Lethela provides marketplace and delivery
                  support. Valid ID may be required on delivery.
                </p>
                <label className="mt-3 flex items-start gap-2 font-medium">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={ageConfirmed}
                    onChange={(event) => setAgeConfirmed(event.target.checked)}
                  />
                  I confirm that I am 18 or older and will present valid ID on delivery.
                </label>
              </div>
            ) : null}

            <div className="mt-6 flex flex-wrap gap-3">
              <Button
                className="bg-lethela-primary"
                disabled={
                  loading ||
                  Boolean(quoteError) ||
                  deliveryQuote.manualQuoteRequired ||
                  !canPlaceOrder ||
                  shortfall > 0 ||
                  (hasAlcohol && !ageConfirmed) ||
                  !contactDetailsComplete ||
                  !addressComplete
                }
                onClick={placeOrder}
              >
                {loading
                  ? "Redirecting..."
                  : orderingPaused
                    ? "Checkout unavailable"
                    : shortfall > 0
                      ? "Below minimum order"
                      : deliveryQuote.manualQuoteRequired
                        ? "Outside delivery area"
                        : !onlineCheckoutAvailable
                          ? "Online checkout unavailable"
                          : isOzowSandbox
                            ? "Pay with Ozow (sandbox)"
                            : "Pay with Ozow"}
              </Button>
              <Button variant="outline" asChild>
                <Link href="/">Continue shopping</Link>
              </Button>
            </div>

            {error ? <p className="mt-3 text-sm text-red-700">{error}</p> : null}
            <p className="mt-2 text-xs text-slate-600">
              All orders are placed and paid online. Need help?{" "}
              <a href={supportLink} target="_blank" rel="noreferrer" className="underline">
                Message Lethela support
              </a>
              .
            </p>

            {isOzowSandbox ? (
              <p className="mt-3 text-xs text-slate-500">Sandbox checkout is active for testing.</p>
            ) : null}
          </>
        )}
      </main>
      <Footer />
    </div>
  );
}
