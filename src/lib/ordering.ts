// Owner decision (17 Dec 2026): no purchases on the site until setup is finished. Customers can
// still browse stores and products and fill a cart, but no order can be placed, online or by
// WhatsApp. To reopen ordering, set ORDERING_PAUSED_BY_OWNER to false (or set
// NEXT_PUBLIC_ORDERING_PAUSED=false, which the end-to-end tests use).
const ORDERING_PAUSED_BY_OWNER = true;

export const ORDERING_PAUSED_MESSAGE =
  "Ordering opens soon. You can look around and fill your cart, but orders cannot be placed yet.";

export function isOrderingPaused() {
  const setting = process.env.NEXT_PUBLIC_ORDERING_PAUSED?.trim().toLowerCase();
  if (setting === "false") return false;
  if (setting === "true") return true;
  return ORDERING_PAUSED_BY_OWNER;
}
