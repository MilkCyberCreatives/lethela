import { photoToSave } from "@/server/photo-library-import";
import { NextResponse } from "next/server";
import { ProductImageSchema } from "@/lib/product-images";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { aiModerateProduct } from "@/lib/ai";
import { tidyProductName } from "@/lib/product-name-spelling";
import { hasDraftChanges, mergeDraft, withDraft } from "@/lib/product-draft";
import { loadProductDraft, saveProductDraft } from "@/server/product-drafts";
import { requireVendorAccount } from "@/lib/authz";
import {
  LIQUOR_LICENCE_REQUIRED,
  catalogInputErrorMessage,
  hasCurrentLiquorLicence,
} from "@/lib/catalog-input";

const ProductPatchSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(120)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug must be lowercase kebab-case")
    .optional(),
  description: z.string().trim().max(1200).nullable().optional(),
  priceCents: z.number().int().min(100).max(2_000_000).optional(),
  image: ProductImageSchema,
  isAlcohol: z.boolean().optional(),
  abv: z.number().min(0).max(100).nullable().optional(),
  inStock: z.boolean().optional(),
});

async function assertOwnership(vendorId: string, id: string) {
  const product = await prisma.product.findFirst({
    where: { id, vendorId },
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      priceCents: true,
      image: true,
      isAlcohol: true,
      abv: true,
      status: true,
    },
  });
  if (!product) throw new Error("Product not found");
  return product;
}

type Params = { params: Promise<{ id: string }> };

export async function DELETE(_req: Request, { params }: Params) {
  try {
    const { vendorId } = await requireVendorAccount("MANAGER");
    const { id } = await params;
    await assertOwnership(vendorId, id);
    await prisma.product.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (error: any) {
    return NextResponse.json(
      { ok: false, error: error.message || "Delete failed" },
      { status: 404 },
    );
  }
}

export async function PATCH(req: Request, { params }: Params) {
  try {
    const { vendorId } = await requireVendorAccount("MANAGER");
    const { id } = await params;
    const ownedProduct = await assertOwnership(vendorId, id);

    const raw = await req.json().catch(() => ({}));
    const parsed = ProductPatchSchema.safeParse(raw);
    if (!parsed.success) {
      const fieldErrors = parsed.error.flatten().fieldErrors;
      return NextResponse.json(
        { ok: false, error: catalogInputErrorMessage(parsed.error), fieldErrors },
        { status: 400 },
      );
    }

    const data = parsed.data;
    // The edit form sends every field, so compare with what is saved: only a real change counts.
    // An empty text box and a missing value mean the same thing.
    const blankToNull = (value: unknown) => (value === "" ? null : (value ?? null));
    const changed = <K extends keyof typeof ownedProduct>(key: K, next: unknown) =>
      next !== undefined && blankToNull(next) !== blankToNull(ownedProduct[key]);

    // Turning liquor on needs a current licence. Saving an existing liquor item (for example to
    // mark it out of stock) does not, so a lapsed licence never locks the vendor out.
    if (data.isAlcohol && !ownedProduct.isAlcohol && !(await hasCurrentLiquorLicence(vendorId))) {
      return NextResponse.json({ ok: false, error: LIQUOR_LICENCE_REQUIRED }, { status: 403 });
    }

    if (changed("name", data.name) || changed("description", data.description)) {
      const moderation = await aiModerateProduct(data.name ?? "", data.description ?? "");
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
    }

    if (data.slug) {
      const existing = await prisma.product.findUnique({
        where: { vendorId_slug: { vendorId, slug: data.slug } },
        select: { id: true },
      });
      if (existing && existing.id !== id) {
        return NextResponse.json(
          { ok: false, error: "You already have a product with this link. Change the link." },
          { status: 409 },
        );
      }
    }

    const photo = await photoToSave(data.image);
    if (photo.response) return photo.response;
    data.image = photo.image;

    // Saving the built-in spelling fix of the saved name (a typo or capitals only) is not a new
    // product, so an approved product stays on sale.
    const nameChangeIsSpellingFix =
      data.name !== undefined && data.name === tidyProductName(ownedProduct.name).name;
    const approvalSensitiveChange =
      (changed("name", data.name) && !nameChangeIsSpellingFix) ||
      changed("slug", data.slug) ||
      changed("description", data.description) ||
      changed("priceCents", data.priceCents) ||
      changed("image", data.image) ||
      changed("isAlcohol", data.isAlcohol) ||
      changed("abv", data.abv);
    // An item already on sale stays on sale as it is: the change waits for review and replaces it
    // once approved. Stock changes (and a spelling fix of the name) apply straight away.
    if (ownedProduct.status === "APPROVED") {
      const { inStock, ...reviewable } = data;
      if (nameChangeIsSpellingFix) delete reviewable.name;
      const waiting = await loadProductDraft(id);
      const draft = mergeDraft(waiting, reviewable, ownedProduct);
      if (approvalSensitiveChange || hasDraftChanges(waiting)) await saveProductDraft(id, draft);
      const product = await prisma.product.update({
        where: { id },
        data: {
          ...(inStock !== undefined ? { inStock } : {}),
          ...(nameChangeIsSpellingFix ? { name: data.name } : {}),
          ...(hasDraftChanges(draft) ? { reviewReason: null } : {}),
        },
      });
      return NextResponse.json({
        ok: true,
        product: { ...withDraft(product, draft), pendingChanges: hasDraftChanges(draft) },
        pendingReview: hasDraftChanges(draft),
      });
    }

    const product = await prisma.product.update({ where: { id }, data });
    return NextResponse.json({ ok: true, product });
  } catch (error: any) {
    return NextResponse.json(
      { ok: false, error: error.message || "Update failed" },
      { status: 404 },
    );
  }
}
