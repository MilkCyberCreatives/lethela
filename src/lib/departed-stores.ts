import { isAdminRole } from "@/lib/auth-roles";
import { prisma } from "@/lib/db";

// Stores that left Lethela. Lethela never emails or WhatsApps them again, whatever the reason
// for the message, and hides the store once (see departed-store-retirement.ts). Nothing is
// deleted. To bring a store back, remove it here first, then approve it in Admin > Vendors.
//
// Klipfontein Tavern: Gauta, 26 Dec 2026, "Do not send klipfontein tavern an email at all please".
export const DEPARTED_STORES = [
  { slug: "klipfontein-tavern", name: "Klipfontein Tavern" },
] as const;

type DepartedContacts = { stores: number; emails: Set<string>; phones: Set<string> };

/** Matches however the store is typed, also when its link got a number at the end. */
export function departedStoreWhere(store: (typeof DEPARTED_STORES)[number]) {
  return {
    OR: [
      { slug: { startsWith: store.slug } },
      ...[store.name, store.name.toLowerCase(), store.name.toUpperCase()].map((name) => ({
        name: { contains: name },
      })),
    ],
  };
}

/** One form per mailbox: no capitals, and Gmail ignores dots and anything after a plus. */
export function mailboxKey(value: string | null | undefined) {
  const raw = String(value || "").trim();
  // "Store Name <address>" is a valid recipient too.
  const email = (raw.match(/<([^<>]+)>\s*$/)?.[1] ?? raw).trim().toLowerCase();
  const at = email.lastIndexOf("@");
  if (at < 1) return "";
  const domain = email.slice(at + 1);
  const local = email.slice(0, at).split("+")[0];
  return domain === "gmail.com" || domain === "googlemail.com"
    ? `${local.replaceAll(".", "")}@gmail.com`
    : `${local}@${domain}`;
}

/** The last nine digits: the same for 072..., +2772... and whatsapp:+2772... */
export function phoneKey(value: string | null | undefined) {
  const digits = String(value || "").replace(/\D/g, "");
  return digits.length >= 9 ? digits.slice(-9) : "";
}

const CACHE_MS = 60_000;
let cached: { at: number; contacts: DepartedContacts } | null = null;

/**
 * Every address and number that belongs to a departed store: the store's own, its owner's and its
 * team's. Read from the database so no contact details sit in the code. Lethela's own admins are
 * left out when they are on the store's team, so they keep their alerts.
 */
export async function loadDepartedContacts(): Promise<DepartedContacts> {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.contacts;
  const person = { select: { email: true, phone: true, role: true } } as const;
  const vendors = await prisma.vendor.findMany({
    where: { OR: DEPARTED_STORES.map(departedStoreWhere) },
    select: { email: true, phone: true, owner: person, members: { select: { user: person } } },
  });
  const emails = new Set<string>();
  const phones = new Set<string>();
  for (const vendor of vendors) {
    const people = [vendor.owner, ...vendor.members.map((member) => member.user)].filter(
      (user) => user && !isAdminRole(user.role),
    );
    for (const contact of [vendor, ...people]) {
      const email = mailboxKey(contact?.email);
      const phone = phoneKey(contact?.phone);
      if (email) emails.add(email);
      if (phone) phones.add(phone);
    }
  }
  const contacts = { stores: vendors.length, emails, phones };
  cached = { at: Date.now(), contacts };
  return contacts;
}

/**
 * Drops departed stores from a list of email recipients. If the list cannot be read this throws,
 * so an email is held back rather than risked.
 */
export async function withoutDepartedEmails(recipients: string[]) {
  const { emails } = await loadDepartedContacts();
  return recipients.filter((recipient) => !emails.has(mailboxKey(recipient)));
}

/** The same for WhatsApp numbers. */
export async function withoutDepartedPhones(recipients: string[]) {
  const { phones } = await loadDepartedContacts();
  return recipients.filter((recipient) => !phones.has(phoneKey(recipient)));
}
