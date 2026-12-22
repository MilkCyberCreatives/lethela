import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import sharp from "sharp";
import lethelaImageLoader from "@/lib/image-loader";
import { requestedPhotoWidth } from "@/lib/photo-widths";
import { resizeStoredPhoto } from "@/server/database-files";

test("no photo goes through Vercel's paid resizer", async () => {
  const config = await readFile("next.config.mjs", "utf8");
  assert.match(config, /loader: "custom"/);
  assert.equal(
    lethelaImageLoader({ src: "/media/products/a.webp", width: 300 }),
    "/media/products/a.webp?w=384",
  );
  assert.equal(
    lethelaImageLoader({ src: "/media/products/a.webp", width: 3840 }),
    "/media/products/a.webp?w=1200",
  );
  assert.equal(lethelaImageLoader({ src: "/hero.jpg", width: 640 }), "/hero.jpg");
  assert.equal(
    lethelaImageLoader({ src: "https://example.org/a.jpg", width: 640 }),
    "https://example.org/a.jpg",
  );
});

test("only the listed widths are resized, and photos are never enlarged", async () => {
  assert.equal(requestedPhotoWidth("384"), 384);
  for (const value of [null, "", "385", "99999", "-1", "abc"]) {
    assert.equal(requestedPhotoWidth(value), null);
  }
  const data = await sharp({
    create: { width: 500, height: 400, channels: 3, background: "#b30019" },
  })
    .webp()
    .toBuffer();
  const small = await sharp((await resizeStoredPhoto({ data, mime: "image/webp" }, 128)).data);
  assert.equal((await small.metadata()).width, 128);
  const same = await sharp((await resizeStoredPhoto({ data, mime: "image/webp" }, 1200)).data);
  assert.equal((await same.metadata()).width, 500);
});
