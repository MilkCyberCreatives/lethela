import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/**
 * Next's keys for previews and for refreshing saved pages. The package comes without them, because
 * anyone can download it. They follow from the server's own secret, so every process and every
 * restart has the same ones; without a secret they are random.
 */
export function giveNextItsKeys(built: string, secret?: string) {
  const own = secret || crypto.randomBytes(32).toString("hex");
  const key = (name: string) =>
    crypto.createHmac("sha256", own).update(`lethela-next-${name}`).digest("hex");
  const keys = {
    previewModeId: key("id").slice(0, 32),
    previewModeSigningKey: key("signing"),
    previewModeEncryptionKey: key("encryption"),
  };
  const save = (file: string, value: unknown) => {
    const text = JSON.stringify(value);
    if (fs.existsSync(file) && fs.readFileSync(file, "utf8") === text) return;
    // Renamed into place, so another process never reads half a file.
    fs.writeFileSync(`${file}.${process.pid}`, text, { mode: 0o600 });
    fs.renameSync(`${file}.${process.pid}`, file);
  };
  const manifest = path.join(built, "prerender-manifest.json");
  save(manifest, { ...JSON.parse(fs.readFileSync(manifest, "utf8")), preview: keys });
  save(path.join(built, "server", "preview-props.json"), keys);
}
