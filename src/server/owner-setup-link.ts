import { createPasswordResetToken } from "@/lib/password-reset";
import {
  OWNER_SETUP_LINK_DAYS,
  ownerSetupMessage,
  ownerSetupWhatsAppLink,
} from "@/lib/managed-stores";

/** The one-time link a store owner uses to choose their first password, ready to send. */
export function buildOwnerSetupLink(input: {
  origin: string;
  owner: { id: string; email: string; name: string | null };
  store: { name: string; phone: string | null };
}) {
  const token = createPasswordResetToken({
    userId: input.owner.id,
    email: input.owner.email,
    passwordHash: "",
    expiresInMinutes: OWNER_SETUP_LINK_DAYS * 24 * 60,
  });
  const setupUrl = `${input.origin}/reset-password?welcome=1&token=${encodeURIComponent(token)}`;
  const message = ownerSetupMessage({
    ownerName: input.owner.name,
    storeName: input.store.name,
    setupUrl,
  });
  return { setupUrl, whatsappUrl: ownerSetupWhatsAppLink(input.store.phone, message) };
}
