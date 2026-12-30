import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";

export const ORDER_CHANGED_MESSAGE = "This order has just changed. Refresh and try again.";

/**
 * Changes an order only if its status is still the one that was checked. A store, a rider and an
 * admin can press a button in the same second: the first one counts, and the other is told.
 */
export async function moveOrder(
  order: { id: string; status: string },
  data: Prisma.OrderUncheckedUpdateManyInput,
) {
  const moved = await prisma.order.updateMany({
    where: { id: order.id, status: order.status },
    data,
  });
  return moved.count === 1;
}
