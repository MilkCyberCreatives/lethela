import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { logAdminAudit } from "@/lib/admin-audit";
import { requireAdminRequest } from "@/lib/admin-auth";
import {
  findErrandOrder,
  listErrandsForAdmin,
  recordMoneyReturned,
  recordRefundPaid,
  recordShoppingMoney,
} from "@/lib/errand-orders";
import { ERRAND_MONEY_METHODS, type ErrandMoneyMethod } from "@/lib/errands";

const ref = z.string().trim().min(3).max(80);
const reference = z.string().trim().min(3).max(120);
const BodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("money-sent"),
    ref,
    reference,
    method: z.enum(
      Object.keys(ERRAND_MONEY_METHODS) as [ErrandMoneyMethod, ...ErrandMoneyMethod[]],
    ),
  }),
  z.object({ action: z.literal("money-returned"), ref }),
  z.object({ action: z.literal("refund-paid"), ref, reference }),
]);

export async function GET(req: NextRequest) {
  const guard = await requireAdminRequest(req);
  if (!guard.ok) {
    return NextResponse.json({ ok: false, error: guard.error }, { status: guard.status });
  }
  return NextResponse.json({ ok: true, errands: await listErrandsForAdmin() });
}

export async function POST(req: NextRequest) {
  const parsed = BodySchema.safeParse(await req.json().catch(() => ({})));
  const guard = await requireAdminRequest(
    req,
    parsed.data?.action === "refund-paid" ? "refunds:manage" : "orders:manage",
  );
  if (!guard.ok) {
    return NextResponse.json({ ok: false, error: guard.error }, { status: guard.status });
  }
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Fill in the payment reference first." },
      { status: 400 },
    );
  }
  const input = parsed.data;
  const found = await findErrandOrder(input.ref);
  if (!found) return NextResponse.json({ ok: false, error: "Order not found." }, { status: 404 });

  const actor = guard.actor;
  const result =
    input.action === "money-sent"
      ? await recordShoppingMoney(found, { ...input, actor })
      : input.action === "refund-paid"
        ? await recordRefundPaid(found, { reference: input.reference, actor })
        : await recordMoneyReturned(found, { actor });
  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
  }
  await logAdminAudit({
    actor,
    action: `buy_for_me_${input.action.replace("-", "_")}`,
    targetType: "order",
    targetId: found.order.id,
    after: { publicId: found.order.publicId, ...input },
  });
  return NextResponse.json({ ok: true });
}
