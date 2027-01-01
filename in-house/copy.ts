// Brings the live data across, once: node current/in-house/copy.ts [key|settings|trial|data]
// Everything is written to a new file. It becomes the live database only if every table matches
// the old one, and never replaces a database that is already in use. A trial does all of it and
// then throws the new file away.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DATABASE, HOME, PRIVATE, RELEASE, restart, writePrivate } from "./home.ts";
import {
  type TableInfo,
  type Value,
  SQLITE_TYPE,
  fingerprint,
  kindOf,
  toSqlite,
  toSqliteIndex,
} from "./copy-format.ts";
import { type PrivateKeys, createKeys, open, signRequest } from "./seal.ts";
import { addMissing, openDatabase, readSchema } from "./schema.ts";

const FROM = process.env.LETHELA_COPY_FROM || "https://www.lethela.co.za/api/handover";
const PIECE = 2 * 1024 * 1024;
const q = (name: string) => `"${name.replace(/"/g, '""')}"`;

function readKeys(): PrivateKeys {
  return JSON.parse(fs.readFileSync(path.join(PRIVATE, "key.json"), "utf8"));
}

async function ask(keys: PrivateKeys, question: object): Promise<Buffer> {
  const body = JSON.stringify(question);
  for (let attempt = 1; ; attempt += 1) {
    try {
      const time = String(Date.now());
      const answer = await fetch(FROM, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-lethela-time": time,
          "x-lethela-signature": signRequest(keys, time, body),
        },
        body,
        signal: AbortSignal.timeout(90_000),
      });
      if (!answer.ok) throw new Error(`The live site answered ${answer.status}`);
      return open(keys, Buffer.from(await answer.arrayBuffer()));
    } catch (error) {
      if (attempt === 4) throw error;
      await new Promise((done) => setTimeout(done, attempt * 2000));
    }
  }
}
const askJson = async <T>(keys: PrivateKeys, question: object) =>
  JSON.parse((await ask(keys, question)).toString("utf8")) as T;

async function copySettings(keys: PrivateKeys) {
  const settings = await askJson<Record<string, string>>(keys, { what: "settings" });
  writePrivate("settings.json", settings);
  console.log(`Settings saved: ${Object.keys(settings).length} (names only are ever shown)`);
  console.log(Object.keys(settings).sort().join(" "));
}

type Marked = { sha256: string; size: number };

async function copyTable(keys: PrivateKeys, db: ReturnType<typeof openDatabase>, table: TableInfo) {
  const kinds = table.columns.map((column) => kindOf(table.name, column.type));
  const present = new Set(
    db
      .prepare("SELECT name FROM pragma_table_info(?)")
      .all(table.name)
      .map((row) => String(row.name)),
  );
  const lines = table.columns.map((column, at) => `${q(column.name)} ${SQLITE_TYPE[kinds[at]]}`);
  if (present.size === 0) {
    const key = table.key.length ? [`PRIMARY KEY (${table.key.map(q).join(", ")})`] : [];
    const required = table.columns.map((c, at) => lines[at] + (c.notNull ? " NOT NULL" : ""));
    db.exec(`CREATE TABLE ${q(table.name)} (${[...required, ...key].join(", ")})`);
  } else {
    // A column that only the old database has is kept too.
    table.columns.forEach((column, at) => {
      if (!present.has(column.name))
        db.exec(`ALTER TABLE ${q(table.name)} ADD COLUMN ${lines[at]}`);
    });
  }
  for (const definition of table.indexes) {
    const index = toSqliteIndex(table.name, definition);
    if (index) db.exec(index);
    else console.log(`Left out, only for speed: ${definition}`);
  }
  const insert = db.prepare(
    `INSERT INTO ${q(table.name)} (${table.columns.map((c) => q(c.name)).join(", ")})
     VALUES (${table.columns.map(() => "?").join(", ")})`,
  );
  const hasBytes = kinds.includes("bytes");
  for (let from = 0; from < table.rows; ) {
    const rows = await askJson<unknown[][]>(keys, { what: "rows", table: table.name, from });
    if (!rows.length) break;
    db.exec("BEGIN");
    for (const row of rows) {
      const values: (Value | Buffer)[] = [];
      for (const [at, kind] of kinds.entries()) {
        if (kind !== "bytes" || row[at] === null) {
          values.push(toSqlite(kind, row[at]));
          continue;
        }
        const { sha256, size } = row[at] as Marked;
        const pieces: Buffer[] = [];
        for (let start = 0; start < size; start += PIECE) {
          pieces.push(
            await ask(keys, {
              what: "bytes",
              table: table.name,
              column: table.columns[at].name,
              key: table.key.map((name) => row[table.columns.findIndex((c) => c.name === name)]),
              start,
              length: PIECE,
            }),
          );
        }
        const bytes = Buffer.concat(pieces);
        if (crypto.createHash("sha256").update(bytes).digest("hex") !== sha256)
          throw new Error(`A file in ${table.name} arrived damaged`);
        values.push(bytes);
      }
      insert.run(...values);
    }
    db.exec("COMMIT");
    from += rows.length;
  }
  // Read back from the new file, not from memory.
  const kept = db
    .prepare(`SELECT ${table.columns.map((c) => q(c.name)).join(", ")} FROM ${q(table.name)}`)
    .all()
    .map((row) =>
      table.columns.map((column, at) => {
        const value = row[column.name] as Value | Uint8Array;
        return kinds[at] === "bytes" && value !== null
          ? crypto
              .createHash("sha256")
              .update(value as Uint8Array)
              .digest("hex")
          : (value as Value);
      }),
    );
  const same = kept.length === table.rows && fingerprint(kept) === table.hash;
  console.log(
    `${same ? "same" : "DIFFERENT"} ${table.name} ${kept.length}/${table.rows}${hasBytes ? " (files)" : ""}`,
  );
  return same;
}

async function copyData(keys: PrivateKeys, trial: boolean) {
  if (fs.existsSync(DATABASE)) throw new Error("There is already a live database here. Stopped.");
  fs.mkdirSync(path.dirname(DATABASE), { recursive: true, mode: 0o700 });
  const file = `${DATABASE}.copy`;
  const clear = () => {
    for (const end of ["", "-wal", "-shm"]) fs.rmSync(file + end, { force: true });
  };
  clear();
  const before = await askJson<TableInfo[]>(keys, { what: "tables" });
  // Says everything that cannot be copied at once, before the long part starts.
  const problems = before.flatMap((table) =>
    table.indexes.flatMap((definition) => {
      try {
        toSqliteIndex(table.name, definition);
        return [];
      } catch (error) {
        return [(error as Error).message];
      }
    }),
  );
  if (problems.length) throw new Error(problems.join("; "));
  const db = openDatabase(file);
  db.exec("PRAGMA foreign_keys = OFF; PRAGMA synchronous = OFF");
  addMissing(db, readSchema(RELEASE));
  let matching = 0;
  for (const table of before) if (await copyTable(keys, db, table)) matching += 1;
  const orphans = db.prepare("PRAGMA foreign_key_check").all().length;
  const healthy = db.prepare("PRAGMA integrity_check").get()?.integrity_check === "ok";
  const after = await askJson<TableInfo[]>(keys, { what: "tables" });
  const changed = after.filter(
    (table) => before.find((old) => old.name === table.name)?.hash !== table.hash,
  );
  db.exec("PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode = DELETE");
  db.close();
  const rows = before.reduce((sum, table) => sum + table.rows, 0);
  console.log(`${matching} of ${before.length} tables match, ${rows} rows, ${orphans} loose links`);
  // During a trial the old site is still in use, so it may change.
  if (changed.length && !trial) {
    throw new Error(`The old site changed during the copy: ${changed.map((t) => t.name)}`);
  }
  if (!healthy || orphans || matching !== before.length || after.length !== before.length)
    throw new Error("The copy does not match. The live database was not made.");
  if (trial) {
    clear();
    return console.log(`Trial copy matched: ${before.length} tables, ${rows} rows`);
  }
  fs.fsyncSync(fs.openSync(file, "r+"));
  fs.renameSync(file, DATABASE);
  openDatabase(DATABASE).close();
  restart();
  console.log("The copy matches and is now the live database.");
}

function makeKeys() {
  if (fs.existsSync(path.join(PRIVATE, "key.json"))) return;
  writePrivate("key.json", createKeys());
}

const what = process.argv[2];
if (what === "key") {
  makeKeys();
  const { sign, seal } = readKeys();
  // The public halves: these are meant to be seen.
  fs.writeFileSync(path.join(HOME, "public-key.json"), JSON.stringify({ sign, seal }));
  console.log(JSON.stringify({ sign, seal }));
} else if (what === "settings") await copySettings(readKeys());
else if (what === "data" || what === "trial") await copyData(readKeys(), what === "trial");
else throw new Error("Say what to do: key, settings, trial or data");
