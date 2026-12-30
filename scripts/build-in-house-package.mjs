// Packs the site for Lethela's own server, straight after `next build`. The server collects it from
// /in-house-package/ (in-house/tasks.ts). It holds the built code, no settings and no data.
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

if (!process.env.VERCEL && process.env.LETHELA_PACKAGE !== "1") process.exit(0);

const root = process.cwd();
const from = path.join(root, ".next", "standalone");
const out = path.join(root, "public", "in-house-package");
const work = fs.mkdtempSync(path.join(os.tmpdir(), "in-house-"));
const site = path.join(work, "site");
const commit =
  process.env.VERCEL_GIT_COMMIT_SHA ||
  execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
const prisma = (...args) =>
  execFileSync("npx", ["prisma", ...args], { cwd: root, encoding: "utf8", stdio: "pipe" });

fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(from, site, { recursive: true, dereference: true });
fs.cpSync(path.join(root, ".next", "static"), path.join(site, ".next", "static"), {
  recursive: true,
});
fs.cpSync(path.join(root, "public"), path.join(site, "public"), { recursive: true });
for (const name of fs.readdirSync(site)) {
  if (name.startsWith(".env") || name === "tests" || name === "docs" || name === "archive")
    fs.rmSync(path.join(site, name), { recursive: true });
}

// Pages that were filled from the old database at build time are made afresh on the server.
const manifestFile = path.join(site, ".next", "prerender-manifest.json");
const prerendered = JSON.parse(fs.readFileSync(manifestFile, "utf8"));
const { routes } = prerendered;
for (const [route, { initialRevalidateSeconds }] of Object.entries(routes)) {
  if (!initialRevalidateSeconds) continue;
  const file = path.join(site, ".next", "server", "app", route === "/" ? "index" : route);
  for (const end of [".html", ".rsc", ".meta", ".body"]) fs.rmSync(file + end, { force: true });
  fs.rmSync(`${file}.segments`, { recursive: true, force: true });
}

// Anyone can download the package, so Next's own keys stay out. The server makes its own (app.ts).
const nextKeys = Object.values(prerendered.preview);
prerendered.preview = {};
fs.writeFileSync(manifestFile, JSON.stringify(prerendered));
fs.writeFileSync(path.join(site, ".next", "server", "preview-props.json"), "{}");
for (const name of fs.readdirSync(path.join(site, ".next"), { recursive: true })) {
  const file = path.join(site, ".next", name);
  if (!fs.statSync(file).isFile()) continue;
  const text = fs.readFileSync(file, "latin1");
  if (nextKeys.some((key) => text.includes(key))) throw new Error(`${name} still holds a Next key`);
}

// Passing visitors on is Vercel's part: here it would send a request back to this same server.
const routesFile = path.join(site, ".next", "routes-manifest.json");
const manifest = JSON.parse(fs.readFileSync(routesFile, "utf8"));
manifest.rewrites = { beforeFiles: [], afterFiles: [], fallback: [] };
fs.writeFileSync(routesFile, JSON.stringify(manifest));

// On Vercel the site leaves compressing pages to Vercel. The server does it itself.
const start = path.join(site, "server.js");
fs.writeFileSync(
  start,
  fs.readFileSync(start, "utf8").replace('"compress":false', '"compress":true'),
);

// The same code, with Prisma's SQLite client and the engine for the server's Linux.
const schema = path.join(root, "prisma", "schema.prisma");
const client = path.join(work, "client");
// Beside the real one, because Prisma looks for its own packages from where the schema is.
const copy = path.join(root, "prisma", "in-house.prisma");
fs.writeFileSync(
  copy,
  fs
    .readFileSync(schema, "utf8")
    .replace(
      'provider = "prisma-client-js"',
      `provider = "prisma-client-js"\n  output = ${JSON.stringify(client)}\n  binaryTargets = ["rhel-openssl-3.0.x"${process.env.LETHELA_PACKAGE === "1" ? ', "native"' : ""}]`,
    ),
);
try {
  prisma("generate", "--schema", copy);
} finally {
  fs.rmSync(copy);
}
const target = path.join(site, "node_modules", ".prisma", "client");
fs.rmSync(target, { recursive: true, force: true });
fs.cpSync(client, target, { recursive: true });
for (const file of fs.readdirSync(target)) {
  if (/wasm|edge/.test(file)) fs.rmSync(path.join(target, file), { recursive: true });
}

fs.cpSync(path.join(root, "in-house"), path.join(site, "in-house"), { recursive: true });
fs.writeFileSync(
  path.join(site, "in-house", "schema.sql"),
  prisma("migrate", "diff", "--from-empty", "--to-schema-datamodel", schema, "--script"),
);
fs.writeFileSync(path.join(site, "version.json"), JSON.stringify({ commit }));

fs.mkdirSync(out, { recursive: true });
const file = path.join(out, `lethela-${commit}.tgz`);
execFileSync("tar", ["-czf", file, "-C", site, "."]);
const sha256 = crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
fs.copyFileSync(path.join(root, "in-house", "install.cjs"), path.join(out, "install.cjs"));
fs.writeFileSync(path.join(out, "version.json"), JSON.stringify({ commit, sha256 }));
if (process.env.LETHELA_PACKAGE !== "1") fs.rmSync(work, { recursive: true });
console.log(
  `In-house package ${commit.slice(0, 7)}: ${(fs.statSync(file).size / 1e6).toFixed(1)} MB`,
);
