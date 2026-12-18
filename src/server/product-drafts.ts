// Stores a change to an approved item while it waits for review, so the approved version stays on
// sale meanwhile. Kept in its own table, created by the app when first needed (like uploads and
// notifications), so the Product table and every query on it stay exactly as they are.
import { prisma, prismaRuntimeInfo } from "@/lib/db";
import { hasDraftChanges, parseDraft, type DraftChanges } from "@/lib/product-draft";

let tableReady: Promise<void> | null = null;

export function ensureProductDraftsTable() {
  if (!tableReady) {
    const time = prismaRuntimeInfo.provider === "postgresql" ? "TIMESTAMP(3)" : "DATETIME";
    tableReady = prisma
      .$executeRawUnsafe(
        `CREATE TABLE IF NOT EXISTS "app_product_drafts" (
          "product_id" TEXT NOT NULL PRIMARY KEY,
          "changes" TEXT NOT NULL,
          "updated_at" ${time} NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`,
      )
      .then(() => undefined)
      .catch((error) => {
        tableReady = null;
        throw error;
      });
  }
  return tableReady;
}

type DraftRow = { product_id: string; changes: string };

/** Waiting changes for the given items (all items when no ids are given). */
export async function loadProductDrafts(productIds?: string[]) {
  const drafts = new Map<string, DraftChanges>();
  if (productIds && productIds.length === 0) return drafts;
  await ensureProductDraftsTable();
  const rows = await prisma.$queryRawUnsafe<DraftRow[]>(
    `SELECT "product_id", "changes" FROM "app_product_drafts"`,
  );
  const wanted = productIds ? new Set(productIds) : null;
  for (const row of rows) {
    if (wanted && !wanted.has(row.product_id)) continue;
    const draft = parseDraft(row.changes);
    if (hasDraftChanges(draft)) drafts.set(row.product_id, draft);
  }
  return drafts;
}

export async function loadProductDraft(productId: string) {
  return (await loadProductDrafts([productId])).get(productId) ?? null;
}

/** Saves the waiting change, or clears it when nothing is left to review. */
export async function saveProductDraft(productId: string, draft: DraftChanges) {
  await ensureProductDraftsTable();
  if (!hasDraftChanges(draft)) {
    await deleteProductDraft(productId);
    return;
  }
  const changes = JSON.stringify(draft);
  await prisma.$executeRaw`INSERT INTO "app_product_drafts" ("product_id", "changes", "updated_at")
    VALUES (${productId}, ${changes}, CURRENT_TIMESTAMP)
    ON CONFLICT ("product_id") DO UPDATE SET "changes" = excluded."changes", "updated_at" = CURRENT_TIMESTAMP`;
}

export async function deleteProductDraft(productId: string) {
  await ensureProductDraftsTable();
  await prisma.$executeRaw`DELETE FROM "app_product_drafts" WHERE "product_id" = ${productId}`;
}
