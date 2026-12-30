// Lethela's own shop (owner decision, 30 Dec 2026): "We are remote, we use a system of getting
// things for you so we do not have a physical shop yet". So the shop is the Buy for me service: it
// has no address, stock or price list. The customer names the shop to buy from, and the delivery
// fee and the riders asked are worked out from that place (see src/lib/errand-checkout.ts).
export const OWN_SHOP = {
  slug: "lethela-corner",
  name: "Lethela Corner",
  path: "/buy-for-me",
  /** Said wherever the shop is shown, so nobody looks for a counter to collect from. */
  online:
    "Lethela Corner is online only. We bring your order to you, so there is no shop to visit.",
} as const;

export function isOwnShop(slug: string | null | undefined) {
  return slug === OWN_SHOP.slug;
}
