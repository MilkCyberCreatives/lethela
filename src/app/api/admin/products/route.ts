import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAdminRequest } from "@/lib/admin-auth";
import { describeDraft, withDraft, type DraftChanges } from "@/lib/product-draft";
import { loadProductDrafts } from "@/server/product-drafts";

export async function GET(req: NextRequest) {
  const guard = await requireAdminRequest(req, "admin:read");
  if (!guard.ok) {
    return NextResponse.json({ ok: false, error: guard.error }, { status: guard.status });
  }
  const requested = String(req.nextUrl.searchParams.get("status") || "SUBMITTED").toUpperCase();
  const status = ["SUBMITTED", "APPROVED", "CHANGES_REQUESTED", "REJECTED", "ALL"].includes(
    requested,
  )
    ? requested
    : "SUBMITTED";
  // Changes to items already on sale wait in their own list; they are reviewed with the rest.
  const drafts = await loadProductDrafts().catch(() => new Map<string, DraftChanges>());
  const draftIds = [...drafts.keys()];
  const includeDrafts = status === "SUBMITTED" && draftIds.length > 0;
  const [products, grouped] = await Promise.all([
    prisma.product.findMany({
      where:
        status === "ALL"
          ? {}
          : includeDrafts
            ? { OR: [{ status }, { status: "APPROVED", id: { in: draftIds } }] }
            : { status },
      orderBy: { updatedAt: "desc" },
      // "Approve all" acts on this list, so a store with hundreds of items must fit in it.
      take: 2000,
      select: {
        id: true,
        name: true,
        slug: true,
        description: true,
        priceCents: true,
        image: true,
        isAlcohol: true,
        abv: true,
        inStock: true,
        status: true,
        reviewReason: true,
        createdAt: true,
        updatedAt: true,
        vendor: {
          select: { id: true, name: true, status: true, isActive: true },
        },
      },
    }),
    prisma.product.groupBy({ by: ["status"], _count: { _all: true } }),
  ]);
  const countFor = (value: string) => grouped.find((row) => row.status === value)?._count._all ?? 0;
  const rows = products.map((product) => {
    const draft = product.status === "APPROVED" ? drafts.get(product.id) : undefined;
    if (!draft || status !== "SUBMITTED") return product;
    // Shown as waiting, with the new values, and the values on sale now for comparison.
    const live = Object.fromEntries(
      Object.keys(draft).map((key) => [key, product[key as keyof typeof product]]),
    );
    return {
      ...withDraft(product, draft),
      status: "SUBMITTED",
      liveChange: { summary: describeDraft(draft), live },
    };
  });
  const waitingChanges = products.filter(
    (product) => product.status === "APPROVED" && drafts.has(product.id),
  ).length;
  return NextResponse.json({
    ok: true,
    products: rows,
    counts: {
      submitted: countFor("SUBMITTED") + (includeDrafts ? waitingChanges : 0),
      changesRequested: countFor("CHANGES_REQUESTED"),
      approved: countFor("APPROVED"),
      rejected: countFor("REJECTED"),
      total: grouped.reduce((sum, row) => sum + row._count._all, 0),
    },
  });
}
