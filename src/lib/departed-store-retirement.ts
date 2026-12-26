import { prisma } from "@/lib/db";
import { logAdminAudit } from "@/lib/admin-audit";
import { DEPARTED_STORES, departedStoreWhere } from "@/lib/departed-stores";
import { claimOrderNotification, releaseOrderNotification } from "@/lib/order-notifications";

let finished = false;

/**
 * Hides each departed store from customers, once, by suspending it. Sends nothing to anyone and
 * deletes nothing. It never runs twice for a store, so an admin can approve the store again.
 */
export async function retireDepartedStores() {
  if (finished) return 0;
  let hidden = 0;
  for (const store of DEPARTED_STORES) {
    const vendors = await prisma.vendor.findMany({
      where: { ...departedStoreWhere(store), status: { not: "SUSPENDED" } },
      select: { id: true, status: true, isActive: true },
    });
    for (const vendor of vendors) {
      const claimId = `store-departed:${vendor.id}`;
      if (!(await claimOrderNotification(claimId, "hidden", "system"))) continue;
      try {
        await prisma.vendor.update({
          where: { id: vendor.id },
          data: {
            status: "SUSPENDED",
            isActive: false,
            reviewReason: "This store is no longer on Lethela.",
          },
        });
      } catch (error) {
        await releaseOrderNotification(claimId, "hidden", "system").catch(() => null);
        throw error;
      }
      hidden += 1;
      await logAdminAudit({
        actor: "departed-store",
        action: "suspend_vendor",
        targetType: "vendor",
        targetId: vendor.id,
        before: { status: vendor.status, isActive: vendor.isActive },
        after: { status: "SUSPENDED", isActive: false },
      }).catch(() => null);
    }
  }
  finished = true;
  return hidden;
}
