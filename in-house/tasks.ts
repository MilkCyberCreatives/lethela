// Runs every five minutes on Lethela's own server (cron): keeps the site awake and orders chased,
// fetches a new version when Vercel has built one, and makes the daily backup.
import { execFileSync, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { DATABASE, HOME, MOVE_STATUS, readSettings, restart } from "./home.ts";
import { frontDoorPath } from "./front-door.mjs";
import { addMissing, openDatabase, readSchema } from "./schema.ts";

const PACKAGE = process.env.LETHELA_PACKAGE_FROM || "https://www.lethela.co.za/in-house-package";
const SELF = process.env.LETHELA_SELF || "https://lethela.milkcybercreatives.co.za";
// Gauta agreed to the copy on 1 January 2027 (South African time), when Neon reopens.
const MOVE_FROM = Date.parse(process.env.LETHELA_MOVE_FROM || "2027-01-01T00:00:00+02:00");
const BACKUPS_KEPT = 14;
const RELEASES_KEPT = 3;

const at = (...parts: string[]) => path.join(HOME, ...parts);
const log = (text: string) => console.log(`${new Date().toISOString()} ${text}`);

function openSite(pathname: string) {
  return fetch(SELF + frontDoorPath(readSettings().NEXTAUTH_SECRET) + pathname, {
    redirect: "manual",
    signal: AbortSignal.timeout(60_000),
  });
}

/** The new version must answer, name itself, and read its database. */
async function isWorking(commit: string) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await new Promise((done) => setTimeout(done, attempt * 2000));
    try {
      const version = await (await openSite("/api/ops/version")).json();
      const pages = await Promise.all(["/", "/categories"].map((page) => openSite(page)));
      if (version.commit === commit && pages.every((page) => page.status === 200)) return true;
    } catch {
      // Tried again above.
    }
  }
  return false;
}

function pointTo(release: string) {
  fs.rmSync(at("current.new"), { force: true });
  fs.symlinkSync(path.join("releases", release), at("current.new"));
  fs.renameSync(at("current.new"), at("current"));
  restart();
}

async function update() {
  const answer = await fetch(`${PACKAGE}/version.json`, { signal: AbortSignal.timeout(30_000) });
  if (!answer.ok) return log(`No package to check (${answer.status})`);
  const { commit, sha256 } = (await answer.json()) as { commit: string; sha256: string };
  if (!/^[0-9a-f]{7,40}$/.test(commit)) throw new Error("Unexpected package version");
  const now = path.basename(fs.readlinkSync(at("current")));
  const refused = fs.existsSync(at("refused.txt"))
    ? fs.readFileSync(at("refused.txt"), "utf8")
    : "";
  if (commit === now || commit === refused.trim()) return;

  const file = at(`${commit}.tgz`);
  const download = await fetch(`${PACKAGE}/lethela-${commit}.tgz`, {
    signal: AbortSignal.timeout(240_000),
  });
  if (!download.ok) throw new Error(`Package answered ${download.status}`);
  const bytes = Buffer.from(await download.arrayBuffer());
  if (crypto.createHash("sha256").update(bytes).digest("hex") !== sha256)
    throw new Error("The package arrived damaged");
  fs.writeFileSync(file, bytes);
  const release = at("releases", commit);
  fs.rmSync(release, { recursive: true, force: true });
  fs.mkdirSync(release, { recursive: true });
  execFileSync("tar", ["-xzf", file, "-C", release]);
  fs.rmSync(file);

  if (fs.existsSync(DATABASE)) {
    const db = openDatabase(DATABASE);
    const added = addMissing(db, readSchema(release));
    db.close();
    if (added.length) log(`Database now also has ${added.join(", ")}`);
  }
  pointTo(commit);
  // Before the live data has arrived the site has nothing to show, so there is nothing to test.
  if (fs.existsSync(DATABASE) && !(await isWorking(commit))) {
    pointTo(now);
    fs.writeFileSync(at("refused.txt"), commit);
    throw new Error(`Version ${commit} did not work, so ${now} is back`);
  }
  log(`Now on version ${commit} (was ${now})`);
  const old = fs
    .readdirSync(at("releases"))
    .filter((name) => name !== commit && name !== now)
    .sort((a, b) => fs.statSync(at("releases", b)).mtimeMs - fs.statSync(at("releases", a)).mtimeMs)
    .slice(RELEASES_KEPT - 2);
  for (const name of old) fs.rmSync(at("releases", name), { recursive: true, force: true });
}

/** One whole, checked copy of the database a day; the newest two weeks are kept. */
function backup() {
  const day = new Date().toISOString().slice(0, 10);
  if (!fs.existsSync(DATABASE)) return;
  const file = at("backups", `lethela-${day}.db`);
  if (fs.existsSync(file)) return;
  fs.mkdirSync(at("backups"), { recursive: true, mode: 0o700 });
  fs.rmSync(`${file}.new`, { force: true });
  const db = openDatabase(DATABASE);
  db.prepare("VACUUM INTO ?").run(`${file}.new`);
  db.close();
  const copy = new DatabaseSync(`${file}.new`, { readOnly: true });
  const result = copy.prepare("PRAGMA quick_check").get()?.quick_check;
  copy.close();
  if (result !== "ok") throw new Error(`Backup is not readable: ${result}`);
  fs.chmodSync(`${file}.new`, 0o600);
  fs.renameSync(`${file}.new`, file);
  const old = fs
    .readdirSync(at("backups"))
    .filter((name) => /^lethela-\d{4}-\d\d-\d\d\.db$/.test(name))
    .sort()
    .slice(0, -BACKUPS_KEPT);
  for (const name of old) fs.rmSync(at("backups", name));
  log(`Backup made: lethela-${day}.db`);
}

/** Whether Vercel passes visitors on to this server, in the version that is installed here. */
function isOpen() {
  const file = at("current", "in-house", "front-door.json");
  return Boolean(JSON.parse(fs.readFileSync(file, "utf8")).backend);
}

/**
 * The one-time move. While Vercel still runs the site this only tries the copy, until it has worked
 * once. When Vercel passes visitors on (front-door.json), it brings the settings and then the data.
 * It stops by itself for good as soon as there is a live database.
 */
function move() {
  if (fs.existsSync(DATABASE) || !fs.existsSync(at("private", "key.json"))) return;
  if (Date.now() < MOVE_FROM) return;
  const backend = isOpen();
  const status = fs.existsSync(MOVE_STATUS) ? fs.readFileSync(MOVE_STATUS, "utf8") : "";
  if (!backend && status.includes("Trial copy matched")) return;
  for (const part of backend ? ["settings", "data"] : ["trial"]) {
    const run = spawnSync(process.execPath, [at("current", "in-house", "copy.ts"), part], {
      encoding: "utf8",
    });
    process.stdout.write(run.stdout);
    const problem = /^Error: .*$/m.exec(run.stderr)?.[0] ?? (run.status ? "Error" : "");
    const said = problem || run.stdout.trim().split("\n").pop();
    // Setting names stay in the log here; the status is public.
    const line = part === "settings" && !problem ? "Settings copied" : said;
    fs.writeFileSync(MOVE_STATUS, `${new Date().toISOString()} ${part}: ${line}\n`);
    if (run.status !== 0) throw new Error(`${part}: ${problem}`);
  }
}

async function sweep() {
  // While Vercel runs the site itself, that site sends the messages. Two would send them twice.
  if (!fs.existsSync(DATABASE) || !isOpen()) return;
  const answer = await openSite("/api/cron/order-sweep");
  if (!answer.ok) throw new Error(`The order check answered ${answer.status}`);
}

/** Two runs never work at the same time. A lock older than 15 minutes was left by a crash. */
function lock() {
  const file = at("tasks.lock");
  try {
    if (Date.now() - fs.statSync(file).mtimeMs > 15 * 60_000) fs.rmSync(file);
  } catch {
    // No lock.
  }
  try {
    fs.writeFileSync(file, String(process.pid), { flag: "wx" });
    return true;
  } catch {
    return false;
  }
}

if (lock()) {
  let failed = false;
  try {
    for (const step of [backup, update, move, sweep]) {
      try {
        await step();
      } catch (error) {
        failed = true;
        log(`${step.name} failed: ${error instanceof Error ? error.message : error}`);
      }
    }
  } finally {
    fs.rmSync(at("tasks.lock"), { force: true });
  }
  if (failed) process.exitCode = 1;
}
