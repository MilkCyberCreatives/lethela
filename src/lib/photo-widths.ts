// The only widths /media will resize a photo to. A short fixed list keeps the number of versions
// (and so the work and the cache) small. Stored photos are at most 1200 pixels wide.
export const PHOTO_WIDTHS = [128, 256, 384, 640, 828, 1200] as const;

/** Reads the `w` value of a /media address. Null means "send the photo as it was saved". */
export function requestedPhotoWidth(value: string | null) {
  const width = Number(value);
  return PHOTO_WIDTHS.find((candidate) => candidate === width) ?? null;
}
