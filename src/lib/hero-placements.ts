// Paid spots at the top of the home page. Only vendors who have paid for the space appear here,
// always marked "Sponsored". A spot shows from `startsAt` until `endsAt` (South African time, both
// inclusive), so a booking can be added ahead of time and ends on its own.
//
// To book a spot: add an entry below with the vendor's store slug, their image and copy, the dates
// paid for and the payment reference, then deploy. Unsold spots are filled with Lethela's own
// cards, which invite other vendors to advertise.

export type HeroSlot = "main" | "side";

export type HeroPlacement = {
  /** Unique id for this booking, e.g. "klipfontein-tavern-2027-01". */
  id: string;
  slot: HeroSlot;
  /** The vendor's store slug: the card links to /vendors/<slug>. */
  vendorSlug: string;
  vendorName: string;
  /** Large, short headline, e.g. "Weekend braai packs". */
  headline: string;
  /** One line under the headline, e.g. "Wors, pap and chakalaka for four". */
  line?: string;
  /** Button text, e.g. "Order now". */
  cta?: string;
  /** Image under /public (e.g. "/ads/vendor-photo.webp") or an https URL on allowed image hosts. */
  image: string;
  /** Background colour behind the image, as a hex value. */
  background?: string;
  startsAt: string; // YYYY-MM-DD
  endsAt: string; // YYYY-MM-DD
  /** Ozow or EFT reference for the payment. Kept with the booking for the accounts. */
  paymentRef: string;
};

export const HERO_PLACEMENTS: HeroPlacement[] = [
  // No paid bookings yet. Example of a booking:
  // {
  //   id: "example-store-2027-01",
  //   slot: "main",
  //   vendorSlug: "vendor-abc123",
  //   vendorName: "Example Store",
  //   headline: "Weekend braai packs",
  //   line: "Wors, pap and chakalaka for four",
  //   cta: "Order now",
  //   image: "/ads/example-store.webp",
  //   background: "#F6C445",
  //   startsAt: "2027-01-01",
  //   endsAt: "2027-01-31",
  //   paymentRef: "OZOW-123456",
  // },
];

/** Today's date in South Africa as YYYY-MM-DD. */
function todayInSouthAfrica(now: Date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Johannesburg",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** The paid placements showing today, split by slot, in booking order. */
export function activeHeroPlacements(
  now = new Date(),
  placements: HeroPlacement[] = HERO_PLACEMENTS,
) {
  const today = todayInSouthAfrica(now);
  const live = placements.filter(
    (placement) =>
      placement.vendorSlug.trim() &&
      placement.paymentRef.trim() &&
      placement.startsAt <= today &&
      today <= placement.endsAt,
  );
  return {
    main: live.filter((placement) => placement.slot === "main"),
    side: live.filter((placement) => placement.slot === "side").slice(0, 2),
  };
}

/** Number of spots in each slot shown at once (the main slider rotates through all of its spots). */
export const HERO_SIDE_SPOTS = 2;
