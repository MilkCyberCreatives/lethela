import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireAdminRequest } from "@/lib/admin-auth";
import { logAdminAudit } from "@/lib/admin-audit";
import { autoApproveVendor } from "@/lib/auto-approval";
import { prisma } from "@/lib/db";
import { OwnShopSchema } from "@/lib/managed-stores";
import { OWN_SHOP } from "@/lib/own-shop";
import { isUniqueConstraintError } from "@/lib/registration-schema";
import { createDraftStore } from "@/server/create-store";

const PRIVATE_HEADERS = { "cache-control": "private, no-store" };
const ALREADY_SET_UP = `${OWN_SHOP.name} is already set up.`;

function loadOwnShop() {
  return prisma.vendor.findUnique({
    where: { slug: OWN_SHOP.slug },
    select: { name: true, slug: true, status: true, isActive: true, ownerId: true },
  });
}

/** Whether Lethela's own shop exists yet, and whether the signed-in admin runs it. */
export async function GET(req: NextRequest) {
  const guard = await requireAdminRequest(req, "vendors:approve");
  if (!guard.ok) {
    return NextResponse.json({ ok: false, error: guard.error }, { status: guard.status });
  }
  const [shop, session] = await Promise.all([loadOwnShop(), auth()]);
  return NextResponse.json(
    {
      ok: true,
      shop: shop && {
        name: shop.name,
        slug: shop.slug,
        live: shop.isActive && shop.status === "APPROVED",
        mine: Boolean(shop.ownerId) && shop.ownerId === session?.user?.id,
      },
    },
    { headers: PRIVATE_HEADERS },
  );
}

/** Sets up Lethela's own shop under the signed-in owner's account, with no second login. */
export async function POST(req: NextRequest) {
  const guard = await requireAdminRequest(req, "vendors:approve");
  if (!guard.ok) {
    return NextResponse.json({ ok: false, error: guard.error }, { status: guard.status });
  }
  const session = await auth();
  const ownerId = session?.user?.id;
  if (!ownerId || !["OWNER", "ADMIN"].includes(guard.role)) {
    return NextResponse.json(
      { ok: false, error: `Only Lethela's owner can set up ${OWN_SHOP.name}.` },
      { status: 403 },
    );
  }

  const parsed = OwnShopSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message || "Check the shop details." },
      { status: 400 },
    );
  }
  if (await loadOwnShop()) {
    return NextResponse.json({ ok: false, error: ALREADY_SET_UP }, { status: 409 });
  }

  try {
    // No email on the store itself: alerts reach the owner through their own account.
    const vendor = await prisma.$transaction((tx) =>
      createDraftStore(tx, parsed.data, { ...OWN_SHOP, email: null, ownerId }),
    );
    await logAdminAudit({
      actor: guard.actor,
      action: "create_own_shop",
      targetType: "vendor",
      targetId: vendor.id,
      after: { items: parsed.data.items.length },
    });
    // If this fails, the regular sweep approves it a little later.
    await autoApproveVendor(vendor.id).catch(() => false);
    return NextResponse.json({ ok: true }, { headers: PRIVATE_HEADERS });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return NextResponse.json({ ok: false, error: ALREADY_SET_UP }, { status: 409 });
    }
    throw error;
  }
}
