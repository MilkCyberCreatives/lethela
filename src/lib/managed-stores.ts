import { z } from "zod";
import { NormalizedEmailSchema } from "@/lib/identity";
import { ProductImageSchema } from "@/lib/product-images";
import { STORE_TYPES } from "@/lib/vendor-readiness";
import { whatsAppNumber } from "@/lib/follow-up";

// Lethela can set up a store for an owner who has agreed to join. The account starts without a
// password, so nobody at Lethela knows one. The owner gets a private link to choose their own.
export const OWNER_SETUP_LINK_DAYS = 7;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .default("")
    .transform((value) => value || null);

export const ManagedStoreSchema = z
  .object({
    storeName: z.string().trim().min(2, "Add the store name.").max(120),
    ownerName: optionalText(120),
    email: NormalizedEmailSchema,
    phone: z
      .string()
      .trim()
      .max(40)
      .refine((value) => value.replace(/\D/g, "").length >= 9, "Add the owner's WhatsApp number."),
    storeType: z.enum(STORE_TYPES).or(z.literal("")).optional().default(""),
    address: optionalText(240),
    suburb: optionalText(120),
    city: optionalText(120),
    province: optionalText(120),
    openDays: z.array(z.number().int().min(0).max(6)).max(7).default([]),
    openMin: z.number().int().min(0).max(1439).default(540),
    closeMin: z.number().int().min(1).max(1440).default(1080),
    items: z
      .array(
        z.object({
          name: z.string().trim().min(2, "Each item needs a name.").max(120),
          description: optionalText(1000),
          priceCents: z
            .number()
            .int()
            .min(100, "Each item needs a price of at least R1.")
            .max(2_000_000),
          image: ProductImageSchema,
        }),
      )
      .max(100)
      .default([]),
  })
  .refine((store) => store.openDays.length === 0 || store.openMin < store.closeMin, {
    message: "Closing time must be after opening time.",
    path: ["closeMin"],
  });

export type ManagedStoreInput = z.infer<typeof ManagedStoreSchema>;

/** "Chef King Creationss" becomes "chef-king-creationss", used in the store's web address. */
export function storeSlug(name: string) {
  return (
    name
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60)
      .replace(/-+$/g, "") || "store"
  );
}

/** All seven days, so the owner sees a complete week to edit. Empty when no day was chosen. */
export function weekHours(store: Pick<ManagedStoreInput, "openDays" | "openMin" | "closeMin">) {
  if (store.openDays.length === 0) return [];
  const open = new Set(store.openDays);
  return Array.from({ length: 7 }, (_, day) => ({
    day,
    openMin: store.openMin,
    closeMin: store.closeMin,
    closed: !open.has(day),
  }));
}

/**
 * A setup link may only be made for a store owner who has never been able to sign in. For anyone
 * else it would let an admin take over a working account.
 */
export function canIssueOwnerSetupLink(
  owner: { role: string; passwordHash: string | null; accounts: unknown[] } | null | undefined,
) {
  return Boolean(
    owner && owner.role === "VENDOR" && !owner.passwordHash && owner.accounts.length === 0,
  );
}

export function ownerSetupMessage(input: {
  ownerName?: string | null;
  storeName: string;
  setupUrl: string;
}) {
  const name = String(input.ownerName || "").trim();
  return [
    `Hi ${name || "there"}, this is the Lethela team.`,
    `Your store ${input.storeName} is set up on Lethela.`,
    `Choose your own password here: ${input.setupUrl}`,
    `The link works once, for ${OWNER_SETUP_LINK_DAYS} days. Please don't share it.`,
    "Then sign in to check your menu, prices and opening hours.",
  ].join("\n");
}

export function ownerSetupWhatsAppLink(phone: string | null | undefined, message: string) {
  const number = whatsAppNumber(phone);
  return number ? `https://wa.me/${number}?text=${encodeURIComponent(message)}` : null;
}
