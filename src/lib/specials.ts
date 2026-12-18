import { prisma } from "@/lib/db";
import type { ActiveSpecial } from "@/lib/special-pricing";

/** Specials that are published and running right now, for the given stores. */
export async function getActiveSpecials(
  vendorIds: string[] | null,
  now = new Date(),
): Promise<ActiveSpecial[]> {
  if (vendorIds && vendorIds.length === 0) return [];
  return prisma.special
    .findMany({
      where: {
        ...(vendorIds ? { vendorId: { in: vendorIds } } : {}),
        draft: false,
        startsAt: { lte: now },
        endsAt: { gt: now },
      },
      select: {
        id: true,
        vendorId: true,
        productId: true,
        title: true,
        discountPct: true,
        endsAt: true,
      },
      orderBy: { discountPct: "desc" },
      take: 200,
    })
    .catch(() => []);
}
