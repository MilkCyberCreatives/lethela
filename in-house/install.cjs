/* eslint-disable @typescript-eslint/no-require-imports -- Runs on its own, before anything else. */
// First set-up on the server: put this file in the empty app folder and run it once with Node 24.
// It fetches the newest version; from then on tasks.ts keeps it up to date.
const { execFileSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const from = process.env.LETHELA_PACKAGE_FROM || "https://www.lethela.co.za/in-house-package";
const at = (...parts) => path.join(__dirname, ...parts);

async function get(name) {
  const answer = await fetch(`${from}/${name}`);
  if (!answer.ok) throw new Error(`${name} answered ${answer.status}`);
  return Buffer.from(await answer.arrayBuffer());
}

(async () => {
  if (fs.existsSync(at("current"))) throw new Error("Lethela is already installed here");
  const { commit, sha256 } = JSON.parse((await get("version.json")).toString("utf8"));
  if (!/^[0-9a-f]{7,40}$/.test(commit)) throw new Error("Unexpected package version");
  const bytes = await get(`lethela-${commit}.tgz`);
  if (crypto.createHash("sha256").update(bytes).digest("hex") !== sha256)
    throw new Error("The package arrived damaged");
  fs.writeFileSync(at("first.tgz"), bytes);
  fs.mkdirSync(at("releases", commit), { recursive: true });
  execFileSync("tar", ["-xzf", at("first.tgz"), "-C", at("releases", commit)]);
  fs.rmSync(at("first.tgz"));
  for (const name of ["data", "backups", "private"]) fs.mkdirSync(at(name), { mode: 0o700 });
  fs.symlinkSync(path.join("releases", commit), at("current"));
  fs.copyFileSync(at("current", "in-house", "start.cjs"), at("start.cjs"));
  const run = "node current/in-house";
  const scripts = {
    tasks: `${run}/tasks.ts`,
    key: `${run}/copy.ts key`,
    settings: `${run}/copy.ts settings`,
    data: `${run}/copy.ts data`,
  };
  fs.writeFileSync(at("package.json"), JSON.stringify({ name: "lethela", scripts }, null, 2));
  console.log(`Lethela ${commit} is installed`);
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
