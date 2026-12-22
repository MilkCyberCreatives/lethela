import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAdminRequest } from "@/lib/admin-auth";
import { logAdminAudit } from "@/lib/admin-audit";
import { canIssueOwnerSetupLink } from "@/lib/managed-stores";
import { resolveAppBaseUrl } from "@/lib/password-reset";
import { buildOwnerSetupLink } from "@/server/owner-setup-link";

type Params = { params: Promise<{ id: string }> };

// A fresh link for an owner who has not chosen a password yet, for when the first one expired.
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await requireAdminRequest(req, "vendors:approve");
  if (!guard.ok) {
    return NextResponse.json({ ok: false, error: guard.error }, { status: guard.status });
  }

  const { id } = await params;
  const vendor = await prisma.vendor.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      phone: true,
      owner: {
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          passwordHash: true,
          accounts: { select: { provider: true }, take: 1 },
        },
      },
    },
  });
  if (!vendor) {
    return NextResponse.json({ ok: false, error: "Store not found." }, { status: 404 });
  }
  if (!vendor.owner || !canIssueOwnerSetupLink(vendor.owner)) {
    return NextResponse.json(
      { ok: false, error: "This owner can already sign in, so they reset their own password." },
      { status: 409 },
    );
  }

  await logAdminAudit({
    actor: guard.actor,
    action: "create_owner_setup_link",
    targetType: "vendor",
    targetId: vendor.id,
  });

  return NextResponse.json(
    {
      ok: true,
      ...buildOwnerSetupLink({
        origin: resolveAppBaseUrl(req.nextUrl.origin),
        owner: vendor.owner,
        store: vendor,
      }),
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}
