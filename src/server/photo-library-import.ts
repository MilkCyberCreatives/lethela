// When a vendor pastes a photo link from Open Food Facts, Lethela keeps its own copy of the photo.
// Linked photos can stop loading at any time (the library's image server sometimes refuses
// visitors), so the copy is what customers see. Copies are shrunk to WebP like any upload, and the
// same link is only ever stored once.
import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import sharp from "sharp";
import { isPhotoLibraryImage } from "@/lib/product-images";
import { databasePublicUrl, readDatabaseFile } from "@/server/database-files";
import { storageProvider, uploadStoredFile } from "@/server/supabase";

const MAX_BYTES = 12 * 1024 * 1024;
const TIMEOUT_MS = 12_000;
const USER_AGENT = "Lethela/1.0 (www.lethela.co.za)";
const RAW_IMAGES = "https://openfoodfacts-images.s3.eu-west-3.amazonaws.com/data";

export class PhotoCopyError extends Error {}

async function download(url: string) {
  const response = await fetch(url, {
    headers: { "user-agent": USER_AGENT },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    redirect: "follow",
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const type = response.headers.get("content-type") || "";
  if (!type.startsWith("image/")) throw new Error(`not an image (${type || "no type"})`);
  const declared = Number(response.headers.get("content-length") || 0);
  if (declared > MAX_BYTES) throw new Error("image too large");
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > MAX_BYTES) throw new Error("image too large");
  return buffer;
}

/**
 * Reads the barcode folder and photo name from a library link such as
 * https://images.openfoodfacts.org/images/products/544/900/000/0453/front_fr.21.full.jpg
 */
export function parseLibraryPhotoLink(link: string) {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  const match = url.pathname.match(
    /^\/images\/products\/([0-9/]+)\/([a-z]+_[a-z]{2})\.\d+\.[a-z0-9]+\.jpg$/,
  );
  if (!match) return null;
  const folder = match[1].replace(/\/+$/, "");
  return { folder, barcode: folder.replace(/\//g, ""), key: match[2] };
}

type SelectedImage = {
  imgid?: string | number;
  angle?: string | number | null;
  x1?: string | number | null;
  y1?: string | number | null;
  x2?: string | number | null;
  y2?: string | number | null;
  coordinates_image_size?: string | null;
};

/**
 * The library's image server can refuse requests. The same photo is also kept, uncropped, in the
 * library's public file store: fetch it there and apply the library's own rotation and crop.
 */
async function downloadFromRawStore(link: string) {
  const parsed = parseLibraryPhotoLink(link);
  if (!parsed) throw new Error("unrecognised photo link");
  const info = await fetch(
    `https://world.openfoodfacts.org/api/v2/product/${parsed.barcode}.json?fields=images`,
    { headers: { "user-agent": USER_AGENT }, signal: AbortSignal.timeout(TIMEOUT_MS) },
  );
  if (!info.ok) throw new Error(`product lookup HTTP ${info.status}`);
  const body = (await info.json()) as { product?: { images?: Record<string, SelectedImage> } };
  const selected = body.product?.images?.[parsed.key];
  if (!selected?.imgid) throw new Error("photo not found in the library");

  const raw = await download(`${RAW_IMAGES}/${parsed.folder}/${selected.imgid}.jpg`);
  const angle = Number(selected.angle || 0);
  let image = sharp(raw).rotate();
  if (angle) image = sharp(await image.toBuffer()).rotate(angle);
  const rotated = await image.toBuffer({ resolveWithObject: true });

  const [x1, y1, x2, y2] = [selected.x1, selected.y1, selected.x2, selected.y2].map((v) =>
    Number(v ?? -1),
  );
  if (x2 > x1 && x1 >= 0 && y2 > y1 && y1 >= 0) {
    const scale =
      selected.coordinates_image_size === "full"
        ? 1
        : Math.max(rotated.info.width, rotated.info.height) / 400;
    const left = Math.max(0, Math.round(x1 * scale));
    const top = Math.max(0, Math.round(y1 * scale));
    const width = Math.min(rotated.info.width - left, Math.round((x2 - x1) * scale));
    const height = Math.min(rotated.info.height - top, Math.round((y2 - y1) * scale));
    if (width > 20 && height > 20) {
      return sharp(rotated.data).extract({ left, top, width, height }).jpeg().toBuffer();
    }
  }
  return rotated.data;
}

/**
 * Returns the photo to save for a product or menu item. Library links are replaced by a link to
 * Lethela's own copy; anything else is returned unchanged. Throws PhotoCopyError when a library
 * photo cannot be copied, so the vendor can upload the photo instead.
 */
export async function keepOwnCopyOfLibraryPhoto<T extends string | null | undefined>(
  image: T,
): Promise<T | string> {
  if (!image || !isPhotoLibraryImage(image)) return image;
  if (storageProvider() === "none") return image;

  const name = createHash("sha256").update(image).digest("hex").slice(0, 32);
  const storedPath = `public/library-photos/${name}.webp`;
  if (storageProvider() === "database" && (await readDatabaseFile(storedPath))) {
    return databasePublicUrl(storedPath);
  }

  let buffer: Buffer;
  try {
    buffer = await download(image);
  } catch {
    try {
      buffer = await downloadFromRawStore(image);
    } catch (error) {
      throw new PhotoCopyError(
        `Could not copy that photo (${error instanceof Error ? error.message : "unknown error"}). Please upload the photo instead.`,
      );
    }
  }

  const saved = await uploadStoredFile({
    path: `public/library-photos/${name}.jpg`,
    buffer,
    contentType: "image/jpeg",
    visibility: "public",
  });
  if (!saved.url) throw new PhotoCopyError("Could not save that photo. Please upload it instead.");
  return saved.url;
}

/** Copies a pasted library photo into Lethela's storage; a photo that cannot be copied is a 400. */
export async function photoToSave<T extends string | null | undefined>(image: T) {
  try {
    return { image: await keepOwnCopyOfLibraryPhoto(image) };
  } catch (error) {
    if (!(error instanceof PhotoCopyError)) throw error;
    return {
      response: NextResponse.json(
        { ok: false, error: error.message, fieldErrors: { image: [error.message] } },
        { status: 400 },
      ),
    };
  }
}
