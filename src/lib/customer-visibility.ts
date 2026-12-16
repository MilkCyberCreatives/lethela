import { isPublicCatalogVendor } from "@/lib/public-catalog";

export type CustomerVisibilityInput = {
  name: string;
  slug: string;
  isActive: boolean;
  temporaryClosed: boolean;
  /** Required readiness items still missing (labels from getVendorReadiness). */
  missing: string[];
  /** Approved, in-stock, non-alcohol products plus published, non-alcohol menu items. */
  orderableItemCount: number;
};

export type CustomerVisibility = { shown: boolean; reasons: string[] };

/**
 * Why an approved store is or is not on the public store list. Mirrors the homepage rules in
 * getHomeVendors (home-data.ts): active, not temporarily closed, required profile complete, at
 * least one orderable item, and not a demo or test name. Admins saw "Live" for approved stores
 * that customers could not see, with no reason given.
 */
export function getCustomerVisibility(input: CustomerVisibilityInput): CustomerVisibility {
  const reasons: string[] = [];
  if (!input.isActive) reasons.push("Switched off in admin");
  if (input.temporaryClosed) reasons.push("Store has marked itself temporarily closed");
  for (const label of input.missing) reasons.push(`Missing: ${label.toLowerCase()}`);
  if (!input.missing.includes("Products or menu") && input.orderableItemCount <= 0) {
    reasons.push("No approved, in-stock product or published menu item");
  }
  if (!isPublicCatalogVendor({ name: input.name, slug: input.slug })) {
    reasons.push("Name or link marks it as a demo or test store");
  }
  return { shown: reasons.length === 0, reasons };
}
