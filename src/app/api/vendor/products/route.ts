import { photoToSave } from "@/server/photo-library-import";
import { NextResponse } from "next/server";
import { ProductImageSchema } from "@/lib/product-images";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { describeSpellingFixes, tidyProductName } from "@/lib/product-name-spelling";
import { aiModerateProduct } from "@/lib/ai";
import { describeDraft, withDraft, type DraftChanges } from "@/lib/product-draft";
import { loadProductDrafts } from "@/server/product-drafts";
import { requireVendorAccount } from "@/lib/authz";
import {
  LIQUOR_LICENCE_REQUIRED,
  catalogInputErrorMessage,
  hasCurrentLiquorLicence,
} from "@/lib/catalog-input";

const ProductInputSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(120)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug must be lowercase kebab-case"),
  description: z.string().trim().max(1200).optional().nullable(),
  priceCents: z.number().int().min(100).max(2_000_000),
  image: ProductImageSchema,
  isAlcohol: z.boolean().optional(),
  abv: z.number().min(0).max(100).optional().nullable(),
  inStock: z.boolean().optional(),
});

export async function GET() {
  try {
    const { vendorId } = await requireVendorAccount("STAFF");
    const items = await prisma.product.findMany({
      where: { vendorId },
      orderBy: { updatedAt: "desc" },
      // A tavern or spaza can list hundreds of items; the dashboard must show them all.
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
      },
    });
    // Show the store its own waiting edits, marked, so the form opens with what they last saved.
    const drafts = await loadProductDrafts(items.map((item) => item.id)).catch(
      () => new Map<string, DraftChanges>(),
    );
    const withWaiting = items.map((item) => {
      const draft = drafts.get(item.id);
      return draft
        ? { ...withDraft(item, draft), pendingChanges: true, pendingSummary: describeDraft(draft) }
        : item;
    });
    return NextResponse.json({ ok: true, items: withWaiting });
  } catch (error: any) {
    return NextResponse.json(
      { ok: false, error: error.message || "Not signed in as vendor" },
      { status: 401 },
    );
  }
}

export async function POST(req: Request) {
  try {
    const { vendorId } = await requireVendorAccount("MANAGER");
    const raw = await req.json().catch(() => ({}));
    const parsed = ProductInputSchema.safeParse(raw);
    if (!parsed.success) {
      const fieldErrors = parsed.error.flatten().fieldErrors;
      return NextResponse.json(
        { ok: false, error: catalogInputErrorMessage(parsed.error), fieldErrors },
        { status: 400 },
      );
    }

    // New products get their spelling fixed. Editing a name later keeps exactly what is typed,
    // so a store can always undo a fix it does not want.
    const tidied = tidyProductName(parsed.data.name);
    const body = { ...parsed.data, name: tidied.name };
    if (body.isAlcohol && !(await hasCurrentLiquorLicence(vendorId))) {
      return NextResponse.json({ ok: false, error: LIQUOR_LICENCE_REQUIRED }, { status: 403 });
    }

    const moderation = await aiModerateProduct(body.name, body.description ?? "");
    if (!moderation.allowed) {
      return NextResponse.json(
        {
          ok: false,
          error: "This name or description is not allowed. Please change it.",
          reasons: moderation.reasons ?? [],
        },
        { status: 400 },
      );
    }

    const existing = await prisma.product.findUnique({
      where: { vendorId_slug: { vendorId, slug: body.slug } },
      select: { id: true },
    });
    if (existing) {
      return NextResponse.json(
        { ok: false, error: "You already have a product with this link. Change the link." },
        { status: 409 },
      );
    }

    const photo = await photoToSave(body.image);
    if (photo.response) return photo.response;

    const product = await prisma.product.create({
      data: {
        vendorId,
        name: body.name,
        slug: body.slug,
        description: body.description || null,
        priceCents: body.priceCents,
        image: photo.image || null,
        isAlcohol: Boolean(body.isAlcohol),
        abv: body.abv ?? null,
        inStock: body.inStock ?? true,
        status: "SUBMITTED",
      },
    });

    return NextResponse.json({
      ok: true,
      product,
      spellingFixes: tidied.fixes,
      spellingNote: describeSpellingFixes(tidied.fixes),
    });
  } catch (error: any) {
    return NextResponse.json(
      { ok: false, error: error.message || "Failed to create product" },
      { status: 401 },
    );
  }
}
