// Public photos stored in Lethela's own database (see src/server/database-files.ts).
// Only files saved under public/ are served here; private documents go through /api/files.
import { NextResponse } from "next/server";
import { readDatabaseFile } from "@/server/database-files";

const SAFE_SEGMENT = /^[a-zA-Z0-9][a-zA-Z0-9_\-.]{0,120}$/;

type Params = { params: Promise<{ path: string[] }> };

export async function GET(_req: Request, { params }: Params) {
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

  // Each saved file has a new random name and is never changed, so browsers and the CDN may
  // keep it for a year. That keeps database reads low.
  return new NextResponse(new Uint8Array(stored.data), {
    headers: {
      "content-type": stored.mime,
      "cache-control": "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
    },
  });
}
