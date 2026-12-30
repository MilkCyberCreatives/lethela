import type { Prisma } from "@prisma/client";
import { weekHours, type StoreSetup } from "@/lib/managed-stores";
import { VENDOR_STATUS } from "@/lib/vendor-readiness";

/** Saves a draft store with its owner, opening hours and menu. Approval happens separately. */
export async function createDraftStore(
  tx: Prisma.TransactionClient,
  store: StoreSetup,
  identity: { name: string; slug: string; email: string | null; ownerId: string },
) {
  const vendor = await tx.vendor.create({
    data: {
      ...identity,
      phone: store.phone,
      address: store.address,
      suburb: store.suburb,
      township: store.suburb,
      city: store.city,
      province: store.province,
      storeType: store.storeType || null,
      status: VENDOR_STATUS.DRAFT,
      isActive: false,
      cuisine: "[]",
      members: { create: { userId: identity.ownerId, role: "OWNER" } },
      hours: { create: weekHours(store) },
    },
    select: { id: true, name: true, slug: true, phone: true },
  });
  if (store.items.length > 0) {
    const section = await tx.menuSection.create({
      data: { vendorId: vendor.id, title: "Menu" },
      select: { id: true },
    });
    await tx.item.createMany({
      data: store.items.map((item) => ({
        vendorId: vendor.id,
        sectionId: section.id,
        name: item.name,
        description: item.description,
        priceCents: item.priceCents,
        image: item.image || null,
      })),
    });
  }
  return vendor;
}
