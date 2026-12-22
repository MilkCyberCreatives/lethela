// Public photos stored in Lethela's own database (see src/server/database-files.ts).
// Only files saved under public/ are served here; private documents go through /api/files.
import { NextResponse } from "next/server";
import { requestedPhotoWidth } from "@/lib/photo-widths";
import { readDatabaseFile, resizeStoredPhoto } from "@/server/database-files";

const SAFE_SEGMENT = /^[a-zA-Z0-9][a-zA-Z0-9_\-.]{0,120}$/;

type Params = { params: Promise<{ path: string[] }> };

export async function GET(req: Request, { params }: Params) {
  const { path: segments } = await params;
  if (
    !segments?.length ||
    segments.some((part) => !SAFE_SEGMENT.test(part) || part.includes(".."))
  ) {
    return NextResponse.json({ ok: false, error: "Not found." }, { status: 404 });
  }

  const stored = await readDatabaseFile(`public/${segments.join("/")}`).catch(() => null);
  if (!stored || !stored.mime.startsWith("image/")) {
    return NextResponse.json({ ok: false, error: "Not found." }, { status: 404 });
  }

  // ?w=384 sends a smaller copy (see src/lib/image-loader.ts). If resizing fails, the saved photo
  // is sent instead: a heavier photo is better than none.
  const width = requestedPhotoWidth(new URL(req.url).searchParams.get("w"));
  const photo = width ? await resizeStoredPhoto(stored, width).catch(() => stored) : stored;

  // Each saved file has a new random name and is never changed, so browsers and the CDN may
  // keep it for a year (s-maxage is the part Vercel's CDN reads). That keeps database reads low.
  return new NextResponse(new Uint8Array(photo.data), {
    headers: {
      "content-type": photo.mime,
      "cache-control": "public, max-age=31536000, s-maxage=31536000, immutable",
      "x-content-type-options": "nosniff",
    },
  });
}
