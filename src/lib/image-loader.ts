"use client";

import { PHOTO_WIDTHS } from "@/lib/photo-widths";

/**
 * Picks the photo address for every `next/image` on the site.
 *
 * Vercel's own photo resizing has a monthly allowance on the free plan. Once it is used up Vercel
 * answers "402 Payment required" and every product photo on the site breaks. So Lethela resizes
 * stored photos itself on /media, and photos that ship with the site are served as they are.
 */
export default function lethelaImageLoader({ src, width }: { src: string; width: number }) {
  if (src.startsWith("/media/") && !src.includes("?")) {
    const step = PHOTO_WIDTHS.find((candidate) => candidate >= width) ?? PHOTO_WIDTHS.at(-1);
    return `${src}?w=${step}`;
  }
  if (width <= 828 && /\/lethela-house-campaign\.[^/]*webp$/.test(src)) {
    return "/ads/lethela-house-campaign-828.webp";
  }
  return src;
}
