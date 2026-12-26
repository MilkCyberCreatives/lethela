import { z } from "zod";
import { ERRAND_MAX_LINES, errandProblem, errandTotals } from "@/lib/errands";
import { geocodePlace, routeDistance, geocodeSuburb } from "@/lib/geo";
import { deliveryFeeCents, needsManualDeliveryQuote } from "@/lib/pricing";
import { insideServiceArea } from "@/lib/service-area";

// Prices a buy-for-me request. The quote and the payment both use it, so the customer always
// pays exactly what was shown.

export const ErrandQuoteSchema = z.object({
  shopName: z.string().trim().min(2).max(120),
  shopArea: z.string().trim().min(2).max(140),
  destinationSuburb: z.string().trim().min(2).max(140),
  destinationLat: z.number().min(-90).max(90).optional(),
  destinationLng: z.number().min(-180).max(180).optional(),
  budgetCents: z.number().int().nonnegative(),
  riderTipCents: z.number().int().nonnegative().max(100_000).optional().default(0),
  lines: z
    .array(
      z.object({ name: z.string().trim().min(2).max(140), qty: z.number().int().min(1).max(99) }),
    )
    .max(ERRAND_MAX_LINES),
  notes: z.string().trim().max(500).optional().default(""),
});
export type ErrandQuoteInput = z.infer<typeof ErrandQuoteSchema>;

export function errandFieldProblem(error: z.ZodError) {
  const field = String(error.issues[0]?.path[0] ?? "");
  if (field === "shopName") return "Tell us which shop to buy from.";
  if (field === "shopArea") return "Tell us where the shop is, for example a street or mall.";
  if (field === "lines")
    return "Check your list: each line needs a name and a quantity from 1 to 99.";
  if (field.startsWith("destination")) return "Please check your delivery area.";
  if (field === "budgetCents") return "Set the most you want us to spend.";
  if (field === "customerName") return "Please enter your name (2 to 120 characters).";
  if (field === "customerPhone") return "Please enter a phone number we can call.";
  if (field === "agreed") return "Please agree that Lethela buys these items for you.";
  if (field === "notes") return "Please keep notes under 500 characters.";
  return "Please check your details and try again.";
}

export async function quoteErrand(input: ErrandQuoteInput) {
  const problem = errandProblem(input);
  if (problem) return { ok: false as const, error: problem };

  const destination =
    input.destinationLat != null && input.destinationLng != null
      ? { lat: input.destinationLat, lng: input.destinationLng }
      : null;
  const [shop, home] = await Promise.all([
    geocodePlace([`${input.shopName}, ${input.shopArea}`, input.shopArea]),
    destination ?? geocodeSuburb(input.destinationSuburb),
  ]);
  if (!shop) {
    return {
      ok: false as const,
      error: "We could not find that shop's area. Add the suburb or a nearby mall or street.",
    };
  }
  if (!home) {
    return {
      ok: false as const,
      error: "We could not find your area. Tap Use my location, or type a nearby suburb.",
    };
  }
  if (!insideServiceArea(shop) || !insideServiceArea(home)) {
    return { ok: false as const, error: "Lethela does not deliver there yet." };
  }
  const route = await routeDistance(shop, home);
  if (needsManualDeliveryQuote(route.distanceKm)) {
    return {
      ok: false as const,
      error: "That shop is too far from you. Choose one closer to home.",
    };
  }
  return {
    ok: true as const,
    shop,
    home,
    distanceKm: route.distanceKm,
    ...errandTotals({
      budgetCents: input.budgetCents,
      deliveryCents: deliveryFeeCents(route.distanceKm),
      riderTipCents: input.riderTipCents,
    }),
  };
}
