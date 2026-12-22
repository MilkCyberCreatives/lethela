function sanitizePhone(raw: string) {
  return raw.replace(/\D/g, "");
}

/** Lethela's WhatsApp number, for support only: every order is placed and paid online. */
export function getOrderWhatsAppPhone() {
  const envPhone =
    process.env.NEXT_PUBLIC_WHATSAPP_ORDER_PHONE || process.env.NEXT_PUBLIC_WHATSAPP_PHONE;
  const fallback = "27723908919";
  return sanitizePhone(envPhone || fallback);
}
