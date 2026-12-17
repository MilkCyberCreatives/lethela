import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import sharp from "sharp";
import { isAllowedProductImage, isPhotoLibraryImage } from "@/lib/product-images";
import { databasePublicUrl, prepareFileForStorage } from "@/server/database-files";

test("photos may be uploads or links to a trusted free photo library", () => {
  assert.equal(isAllowedProductImage("/media/user-uploads/u1/a.webp"), true);
  assert.equal(
    isAllowedProductImage(
      "https://images.openfoodfacts.org/images/products/600/951/080/9459/front_en.10.400.jpg",
    ),
    true,
  );
  assert.equal(isAllowedProductImage("https://www.lethela.co.za/ads/x.webp"), true);
  assert.equal(isAllowedProductImage(""), true);
});

test("links to other websites, plain http and odd values are refused", () => {
  assert.equal(isAllowedProductImage("https://example.com/cola.jpg"), false);
  assert.equal(isAllowedProductImage("http://images.openfoodfacts.org/x.jpg"), false);
  assert.equal(isAllowedProductImage("//evil.example/x.jpg"), false);
  assert.equal(isAllowedProductImage("javascript:alert(1)"), false);
  assert.equal(isAllowedProductImage("not a link"), false);
});

test("a photo library link is recognised for the photo credit", () => {
  assert.equal(isPhotoLibraryImage("https://images.openfoodfacts.org/images/products/1.jpg"), true);
  assert.equal(isPhotoLibraryImage("/media/user-uploads/a.webp"), false);
});

test("uploaded photos are shrunk to WebP and lose their metadata", async () => {
  const big = await sharp({
    create: { width: 3000, height: 2000, channels: 3, background: { r: 200, g: 30, b: 30 } },
  })
    .withExif({ IFD0: { Copyright: "secret", ImageDescription: "home" } })
    .jpeg()
    .toBuffer();
  const prepared = await prepareFileForStorage(big, "image/jpeg", "public");
  assert.equal(prepared.mime, "image/webp");
  assert.equal(prepared.extension, "webp");
  const meta = await sharp(prepared.buffer).metadata();
  assert.equal(meta.width, 1200);
  assert.equal(meta.exif, undefined);
  assert.ok(prepared.buffer.length < big.length);
});

test("documents keep more detail, and PDFs are stored unchanged", async () => {
  const scan = await sharp({
    create: { width: 4000, height: 3000, channels: 3, background: "#ffffff" },
  })
    .png()
    .toBuffer();
  const prepared = await prepareFileForStorage(scan, "image/png", "private");
  assert.equal((await sharp(prepared.buffer).metadata()).width, 2200);
  const pdf = Buffer.from("%PDF-1.4 test");
  assert.deepEqual(await prepareFileForStorage(pdf, "application/pdf", "private"), {
    buffer: pdf,
    mime: "application/pdf",
    extension: "pdf",
  });
});

test("public photos are served from /media and private files never are", async () => {
  assert.equal(databasePublicUrl("public/user-uploads/u1/a.webp"), "/media/user-uploads/u1/a.webp");
  const route = await readFile("src/app/media/[...path]/route.ts", "utf8");
  assert.match(route, /readDatabaseFile\(`public\/\$\{segments\.join\("\/"\)\}`\)/);
  assert.match(route, /mime\.startsWith\("image\/"\)/);
});

test("product and menu forms only accept allowed photos", async () => {
  for (const file of [
    "src/app/api/vendor/products/route.ts",
    "src/app/api/vendor/products/[id]/route.ts",
    "src/app/api/vendors/menu/items/route.ts",
    "src/app/api/vendors/menu/items/[id]/route.ts",
  ]) {
    assert.match(await readFile(file, "utf8"), /image: ProductImageSchema/, file);
  }
});
