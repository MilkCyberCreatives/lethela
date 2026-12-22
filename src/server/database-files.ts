// Built-in file storage: uploads are kept in Lethela's own database, so there is no outside
// storage service to pay for or to break. Photos are shrunk to WebP and their metadata (including
// any phone location) is removed before saving. PDFs are stored as they are.
import sharp from "sharp";
import { prisma, prismaRuntimeInfo } from "@/lib/db";

// Longest side, in pixels. Product photos only need to look sharp on a phone; documents such as a
// liquor licence are kept larger so the small print stays readable.
const PUBLIC_MAX_SIDE = 1200;
const DOCUMENT_MAX_SIDE = 2200;

const POSTGRES_TABLE = `CREATE TABLE IF NOT EXISTS "app_stored_files" (
  "path" TEXT NOT NULL,
  "mime" TEXT NOT NULL,
  "size" INTEGER NOT NULL,
  "data" BYTEA NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "app_stored_files_pkey" PRIMARY KEY ("path")
)`;

const SQLITE_TABLE = `CREATE TABLE IF NOT EXISTS "app_stored_files" (
  "path" TEXT NOT NULL PRIMARY KEY,
  "mime" TEXT NOT NULL,
  "size" INTEGER NOT NULL,
  "data" BLOB NOT NULL,
  "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
)`;

let tableReady: Promise<void> | null = null;

/** Creates the storage table the first time it is needed. Additive and safe to repeat. */
export function ensureStoredFileTable() {
  if (!tableReady) {
    const sql = prismaRuntimeInfo.provider === "postgresql" ? POSTGRES_TABLE : SQLITE_TABLE;
    tableReady = prisma
      .$executeRawUnsafe(sql)
      .then(() => undefined)
      .catch((error) => {
        tableReady = null;
        throw error;
      });
  }
  return tableReady;
}

export type PreparedFile = { buffer: Buffer; mime: string; extension: string };

/** Shrinks photos to WebP and strips their metadata. Other files are returned unchanged. */
export async function prepareFileForStorage(
  buffer: Buffer,
  mime: string,
  visibility: "public" | "private",
): Promise<PreparedFile> {
  if (!mime.startsWith("image/")) {
    return { buffer, mime, extension: mime === "application/pdf" ? "pdf" : "bin" };
  }
  const maxSide = visibility === "public" ? PUBLIC_MAX_SIDE : DOCUMENT_MAX_SIDE;
  const output = await sharp(buffer, { failOn: "error" })
    .rotate()
    .resize({ width: maxSide, height: maxSide, fit: "inside", withoutEnlargement: true })
    .webp({ quality: visibility === "public" ? 78 : 86 })
    .toBuffer();
  return { buffer: output, mime: "image/webp", extension: "webp" };
}

export async function saveDatabaseFile(path: string, buffer: Buffer, mime: string) {
  await ensureStoredFileTable();
  await prisma.storedFile.create({
    data: { path, mime, size: buffer.length, data: buffer },
  });
}

export async function readDatabaseFile(path: string) {
  await ensureStoredFileTable();
  const row = await prisma.storedFile.findUnique({
    where: { path },
    select: { data: true, mime: true },
  });
  if (!row) return null;
  return { data: Buffer.from(row.data), mime: row.mime };
}

/** A smaller WebP copy of a stored photo. Photos are never enlarged. */
export async function resizeStoredPhoto(photo: { data: Buffer; mime: string }, width: number) {
  const data = await sharp(photo.data)
    .resize({ width, withoutEnlargement: true })
    .webp({ quality: 75 })
    .toBuffer();
  return { data, mime: "image/webp" };
}

/** Where a public file stored in the database is served from. */
export function databasePublicUrl(path: string) {
  return `/media/${path.replace(/^public\//, "")}`;
}
