import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { optionalReason } from "@/lib/review-reason";
import { prisma } from "@/lib/db";
import { requireAdminRequest } from "@/lib/admin-auth";
import { logAdminAudit } from "@/lib/admin-audit";
import { deleteProductDraft, loadProductDraft } from "@/server/product-drafts";

const ReviewSchema = z
  .object({
    status: z.enum(["APPROVED", "CHANGES_REQUESTED", "REJECTED"]),
    reason: optionalReason(),
  })
  .refine((value) => value.status === "APPROVED" || Boolean(value.reason), {
    path: ["reason"],
    message: "A reason is required.",
  });

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: Params) {
  const guard = await requireAdminRequest(req, "products:approve");
  if (!guard.ok) {
    return NextResponse.json({ ok: false, error: guard.error }, { status: guard.status });
  }
  const parsed = ReviewSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    const reasonProblem = parsed.error.issues.some((issue) => issue.path[0] === "reason");
    return NextResponse.json(
      {
        ok: false,
        error: reasonProblem
          ? "Write a reason of at least 5 characters so the vendor knows what to fix."
          : "Invalid product review payload.",
      },
      { status: 400 },
    );
  }
  const { id } = await params;
  const product = await prisma.product.findUnique({
    where: { id },
    select: {
      id: true,
      status: true,
      isAlcohol: true,
      vendorId: true,
      vendor: {
        select: {
          status: true,
          isActive: true,
          liquorVerificationStatus: true,
          liquorLicenceExpiry: true,
        },
      },
    },
  });
  if (!product)
    return NextResponse.json({ ok: false, error: "Product not found." }, { status: 404 });
  if (
    parsed.data.status === "APPROVED" &&
    (!product.vendor.isActive || !["APPROVED", "ACTIVE"].includes(product.vendor.status))
  ) {
    return NextResponse.json(
      { ok: false, error: "Approve the vendor before approving this product." },
      { status: 409 },
    );
  }
  // A change to an item already on sale: approving puts it on sale, anything else discards it and
  // the approved version stays on sale, with the note telling the store why.
  const draft = product.status === "APPROVED" ? await loadProductDraft(id) : null;
  if (
    parsed.data.status === "APPROVED" &&
    (draft?.isAlcohol ?? product.isAlcohol) &&
    (product.vendor.liquorVerificationStatus !== "APPROVED" ||
      !product.vendor.liquorLicenceExpiry ||
      product.vendor.liquorLicenceExpiry.getTime() <= Date.now())
  ) {
    return NextResponse.json(
      { ok: false, error: "Approve a current liquor licence before this liquor product." },
      { status: 409 },
    );
  }
  if (draft) {
    if (parsed.data.status === "APPROVED" && draft.slug) {
      const clash = await prisma.product.findFirst({
        where: { vendorId: product.vendorId, slug: draft.slug, NOT: { id } },
        select: { id: true },
      });
      if (clash) delete draft.slug;
    }
    const updated = await prisma.product.update({
      where: { id },
      data:
        parsed.data.status === "APPROVED"
          ? { ...draft, reviewReason: null }
          : { reviewReason: `Your last change was not approved: ${parsed.data.reason}` },
      select: { id: true, status: true, reviewReason: true },
    });
    await deleteProductDraft(id);
    await logAdminAudit({
      actor: guard.actor,
      action:
        parsed.data.status === "APPROVED" ? "product_change_approved" : "product_change_declined",
      targetType: "product",
      targetId: id,
      before: { status: product.status },
      after: { changes: draft, reason: updated.reviewReason },
    });
    return NextResponse.json({ ok: true, product: updated });
  }

  const updated = await prisma.product.update({
    where: { id },
    data: {
      status: parsed.data.status,
      reviewReason: parsed.data.status === "APPROVED" ? null : parsed.data.reason,
    },
    select: { id: true, status: true, reviewReason: true },
  });
  await logAdminAudit({
    actor: guard.actor,
    action: `product_${parsed.data.status.toLowerCase()}`,
    targetType: "product",
    targetId: id,
    before: { status: product.status },
    after: { status: updated.status, reason: updated.reviewReason },
  });
  return NextResponse.json({ ok: true, product: updated });
}
