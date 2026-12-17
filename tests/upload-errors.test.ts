import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { describeUploadError } from "@/lib/upload-errors";

test("upload errors are reported without links, hosts or secrets", () => {
  const text = describeUploadError(
    "database",
    new Error(
      "Can't reach database server at ep-cool-db.eu-central-1.aws.neon.tech:5432 postgresql://user:pw@host/db key=abcdefghijklmnopqrstuvwxyz123456 owner a@b.co 0123456789",
    ),
  );
  assert.match(text, /^database: Error: Can't reach database server at \[host\]/);
  assert.doesNotMatch(text, /neon|postgresql:|abcdefghij|a@b\.co|0123456789/);
  assert.ok(text.length <= 170);
});

test("the upload route records why an upload failed and readiness shows it", async () => {
  const route = await readFile("src/app/api/upload/route.ts", "utf8");
  assert.match(route, /await recordUploadError\(config\.provider, error\)/);
  const summary = await readFile("src/lib/profile-nudges.ts", "utf8");
  assert.match(summary, /uploads: \{ storage: storageProvider\(\), lastError: lastUploadError \}/);
});
