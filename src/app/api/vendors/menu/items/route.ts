import { photoToSave } from "@/server/photo-library-import";
import { NextResponse } from "next/server";
import { ProductImageSchema } from "@/lib/product-images";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { describeSpellingFixes, tidyProductName } from "@/lib/product-name-spelling";
import { requireVendorAccount } from "@/lib/authz";
import {
  LIQUOR_LICENCE_REQUIRED,
  catalogInputErrorMessage,
  hasCurrentLiquorLicence,
} from "@/lib/catalog-input";
import { vendorApiErrorStatus } from "@/lib/vendor-api-error";

class MenuInputError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

const ItemInputSchema = z.object({
  sectionId: z.string().trim().min(1),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).nullable().optional(),
  priceCents: z.number().int().min(100).max(2_000_000),
  tags: z.array(z.string().trim().min(1).max(32)).max(12).default([]),
  image: ProductImageSchema,
  isAlcohol: z.boolean().default(false),
  draft: z.boolean().optional(),
});

async function ensureSectionOwner(vendorId: string, sectionId: string) {
  const section = await prisma.menuSection.findFirst({
    where: { id: sectionId, vendorId },
    select: { id: true },
  });

  if (!section) {
    throw new MenuInputError("Choose one of your own menu sections.");
  }
}

export async function POST(req: Request) {
  try {
    const { vendorId } = await requireVendorAccount("MANAGER");
    const body = await req.json().catch(() => ({}));
    const parsed = ItemInputSchema.safeParse({
      ...body,
      priceCents: Number(body?.priceCents),
      tags: Array.isArray(body?.tags)
        ? body.tags.map((tag: unknown) => String(tag).trim()).filter(Boolean)
        : [],
      description: body?.description ? String(body.description).trim() : null,
      image: body?.image ? String(body.image).trim() : null,
      draft: Boolean(body?.draft),
      isAlcohol: Boolean(body?.isAlcohol),
    });

    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: catalogInputErrorMessage(parsed.error),
          fieldErrors: parsed.error.flatten().fieldErrors,
        },
        { status: 400 },
      );
    }

    await ensureSectionOwner(vendorId, parsed.data.sectionId);
    const tidied = tidyProductName(parsed.data.name);

    // Liquor may be saved as a draft, but only shows to customers with a current licence.
    if (parsed.data.isAlcohol && !parsed.data.draft && !(await hasCurrentLiquorLicence(vendorId))) {
      return NextResponse.json({ ok: false, error: LIQUOR_LICENCE_REQUIRED }, { status: 403 });
    }

    const photo = await photoToSave(parsed.data.image);
    if (photo.response) return photo.response;

    const item = await prisma.item.create({
      data: {
        vendorId,
        sectionId: parsed.data.sectionId,
        name: tidied.name,
        description: parsed.data.description || null,
        priceCents: parsed.data.priceCents,
        tags: JSON.stringify(parsed.data.tags),
        image: photo.image || null,
        isAlcohol: parsed.data.isAlcohol,
        draft: parsed.data.draft ?? false,
      },
    });

    return NextResponse.json({
      ok: true,
      item: {
        ...item,
        tags: parsed.data.tags,
      },
      spellingFixes: tidied.fixes,
      spellingNote: describeSpellingFixes(tidied.fixes),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to create menu item.";
    const status = error instanceof MenuInputError ? error.status : vendorApiErrorStatus(error);
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
