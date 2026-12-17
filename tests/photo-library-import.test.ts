import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { keepOwnCopyOfLibraryPhoto, parseLibraryPhotoLink } from "@/server/photo-library-import";

test("library photo links are read into barcode folder and photo name", () => {
  assert.deepEqual(
    parseLibraryPhotoLink(
      "https://images.openfoodfacts.org/images/products/544/900/000/0453/front_fr.21.full.jpg",
    ),
    { folder: "544/900/000/0453", barcode: "5449000000453", key: "front_fr" },
  );
  assert.deepEqual(
    parseLibraryPhotoLink(
      "https://images.openfoodfacts.org/images/products/12345678/front_en.3.400.jpg",
    ),
    { folder: "12345678", barcode: "12345678", key: "front_en" },
  );
  assert.equal(
    parseLibraryPhotoLink("https://images.openfoodfacts.org/images/products/../x.jpg"),
    null,
  );
  assert.equal(parseLibraryPhotoLink("not a link"), null);
});

test("photos that are not library links are kept as they are", async () => {
  assert.equal(await keepOwnCopyOfLibraryPhoto(undefined), undefined);
  assert.equal(await keepOwnCopyOfLibraryPhoto(null), null);
  assert.equal(await keepOwnCopyOfLibraryPhoto(""), "");
  assert.equal(
    await keepOwnCopyOfLibraryPhoto("/media/user-uploads/a.webp"),
    "/media/user-uploads/a.webp",
  );
});

test("every product and menu route stores its own copy of pasted library photos", async () => {
  for (const file of [
    "src/app/api/vendor/products/route.ts",
    "src/app/api/vendor/products/[id]/route.ts",
    "src/app/api/vendors/menu/items/route.ts",
    "src/app/api/vendors/menu/items/[id]/route.ts",
  ]) {
    const source = await readFile(file, "utf8");
    assert.match(source, /await photoToSave\(/, file);
    assert.match(source, /image: photo\.image \|\| null|data\.image = photo\.image/, file);
  }
});

test("products with a photo are listed first, keeping their order", async () => {
  const { photosFirst } = await import("@/lib/public-catalog");
  const list = [
    { id: "a", image: null },
    { id: "b", image: "/media/b.webp" },
    { id: "c", image: "" },
    { id: "d", image: "/media/d.webp" },
  ];
  assert.deepEqual(
    photosFirst(list).map((item) => item.id),
    ["b", "d", "a", "c"],
  );
});
