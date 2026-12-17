// Where a product or menu photo may come from:
// - a photo uploaded to Lethela (stored in our own database, or our older storage), or
// - a link to a free photo library we trust, so the photo takes no storage space at all.
// Links to any other website are refused: they could show anything, or vanish.
import { z } from "zod";

export const PHOTO_LIBRARY_HOSTS = [
  "images.openfoodfacts.org",
  "static.openfoodfacts.org",
  "openfoodfacts-images.s3.eu-west-3.amazonaws.com",
] as const;

function hostOf(value?: string | null) {
  if (!value) return null;
  try {
    return new URL(value).host.toLowerCase();
  } catch {
    return null;
  }
}

function ownHosts() {
  return new Set(
    [
      "www.lethela.co.za",
      "lethela.co.za",
      hostOf(process.env.NEXT_PUBLIC_SITE_URL),
      hostOf(process.env.STORAGE_BUCKET_URL),
      hostOf(process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL),
    ].filter((host): host is string => Boolean(host)),
  );
}

export function isAllowedProductImage(value: string) {
  const image = value.trim();
  if (!image) return true;
  if (image.startsWith("/") && !image.startsWith("//")) return true;
  let url: URL;
  try {
    url = new URL(image);
  } catch {
    return false;
  }
  if (url.protocol !== "https:") return false;
  const host = url.host.toLowerCase();
  return ownHosts().has(host) || (PHOTO_LIBRARY_HOSTS as readonly string[]).includes(host);
}

/** True when the photo is a link to a photo library rather than a file stored by Lethela. */
export function isPhotoLibraryImage(value?: string | null) {
  const host = hostOf(value);
  return Boolean(host && (PHOTO_LIBRARY_HOSTS as readonly string[]).includes(host));
}

export const ProductImageSchema = z
  .string()
  .trim()
  .max(1000)
  .refine(isAllowedProductImage)
  .nullable()
  .optional();
