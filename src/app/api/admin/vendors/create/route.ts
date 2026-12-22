import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAdminRequest } from "@/lib/admin-auth";
import { logAdminAudit } from "@/lib/admin-audit";
import { ManagedStoreSchema, storeSlug, weekHours } from "@/lib/managed-stores";
import { resolveAppBaseUrl } from "@/lib/password-reset";
import { isUniqueConstraintError } from "@/lib/registration-schema";
import { VENDOR_STATUS } from "@/lib/vendor-readiness";
import { buildOwnerSetupLink } from "@/server/owner-setup-link";

const PRIVATE_HEADERS = { "cache-control": "private, no-store" };

// Creates a store for an owner who agreed to join. It stays a draft, and out of customers' sight,
// until the owner has chosen a password: automatic approval needs an owner who can sign in.
export async function POST(req: NextRequest) {
  const guard = await requireAdminRequest(req, "vendors:approve");
  if (!guard.ok) {
    return NextResponse.json({ ok: false, error: guard.error }, { status: guard.status });
  }

  const parsed = ManagedStoreSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message || "Check the store details." },
      { status: 400 },
    );
  }
  const store = parsed.data;

  const [existingUser, existingVendor] = await Promise.all([
    prisma.user.findUnique({ where: { email: store.email }, select: { id: true } }),
    prisma.vendor.findUnique({ where: { email: store.email }, select: { id: true } }),
  ]);
  if (existingUser || existingVendor) {
    return NextResponse.json(
      { ok: false, error: "This email address already has a Lethela account." },
      { status: 409 },
    );
  }

  const baseSlug = storeSlug(store.storeName);
  const slugTaken = await prisma.vendor.findUnique({
    where: { slug: baseSlug },
    select: { id: true },
  });
  const slug = slugTaken ? `${baseSlug}-${randomUUID().slice(0, 6)}` : baseSlug;

  try {
    const { user, vendor } = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { email: store.email, name: store.ownerName, phone: store.phone, role: "VENDOR" },
        select: { id: true, email: true, name: true },
      });
      const vendor = await tx.vendor.create({
        data: {
          name: store.storeName,
          slug,
          email: store.email,
          phone: store.phone,
          address: store.address,
          suburb: store.suburb,
          township: store.suburb,
          city: store.city,
          province: store.province,
          storeType: store.storeType || null,
          ownerId: user.id,
          status: VENDOR_STATUS.DRAFT,
          isActive: false,
          cuisine: "[]",
          members: { create: { userId: user.id, role: "OWNER" } },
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
      return { user, vendor };
    });

    await logAdminAudit({
      actor: guard.actor,
      action: "create_vendor_for_owner",
      targetType: "vendor",
      targetId: vendor.id,
      after: { status: VENDOR_STATUS.DRAFT, items: store.items.length },
    });

    return NextResponse.json(
      {
        ok: true,
        vendor: { id: vendor.id, name: vendor.name, slug: vendor.slug },
        itemCount: store.items.length,
        ...buildOwnerSetupLink({
          origin: resolveAppBaseUrl(req.nextUrl.origin),
          owner: user,
          store: vendor,
        }),
      },
      { headers: PRIVATE_HEADERS },
    );
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return NextResponse.json(
        { ok: false, error: "This store or email address already exists on Lethela." },
        { status: 409 },
      );
    }
    throw error;
  }
}
