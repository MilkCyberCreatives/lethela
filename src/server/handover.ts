// What Lethela's own server may ask for during the move. Everything runs in a read-only
// transaction, so the old database cannot be changed from here.
import { Prisma } from "@prisma/client";
import {
  type Column,
  type TableInfo,
  type Value,
  fingerprint,
  kindOf,
  toSqlite,
} from "../../in-house/copy-format";
import { prisma } from "@/lib/db";

type Db = Prisma.TransactionClient;
export type Question =
  | { what: "settings" }
  | { what: "tables" }
  | { what: "rows"; table: string; from: number }
  | {
      what: "bytes";
      table: string;
      column: string;
      key: unknown[];
      start: number;
      length: number;
    };

const PAGE = 500;
const q = (name: string) => `"${name.replace(/"/g, '""')}"`;

// Everything Lethela's code reads, by the start of its name. What Vercel, Node or the database add
// is left behind. tests/in-house-server.test.ts fails when the code reads a setting missing here.
const MOVED =
  /^(ADMIN|ALLOW|ANTHROPIC|APPROVAL|AUTO|BANK|BUY|CRON|DAILY|DEMO|EMAIL|FORCE|GOOGLE|META|NEXT_PUBLIC|NEXTAUTH|NOMINATIM|OPENAI|OZOW|PASSWORD|PLATFORM|PROFILE|PUSHER|RESEND|RIDER|SENTRY|STORAGE_BUCKET|SUPABASE|SUPPORT|TWILIO|UPLOAD|VENDOR|WEB_PUSH)_/;
const VERCEL_ONLY = /^NEXT_PUBLIC_VERCEL_/;

/** Lethela's own settings, by name, as this server runs with them. */
export function movedSettings(env: Record<string, string | undefined> = process.env) {
  return Object.fromEntries(
    Object.entries(env).filter(
      ([name, value]) => value && MOVED.test(name) && !VERCEL_ONLY.test(name),
    ),
  ) as Record<string, string>;
}

async function readOnly<T>(work: (db: Db) => Promise<T>) {
  return prisma.$transaction(
    async (db: Db) => {
      await db.$executeRawUnsafe("SET TRANSACTION READ ONLY");
      await db.$executeRawUnsafe("SET LOCAL TIME ZONE 'UTC'");
      return work(db);
    },
    { timeout: 50_000, maxWait: 10_000, isolationLevel: "RepeatableRead" as never }, // Not in the SQLite client's types.
  );
}

async function describe(db: Db): Promise<Omit<TableInfo, "rows" | "hash">[]> {
  const odd = await db.$queryRawUnsafe<{ name: string }[]>(
    `SELECT relname::text AS name FROM pg_class
     WHERE relnamespace = 'public'::regnamespace AND relkind NOT IN ('r','i','S')`,
  );
  if (odd.length) throw new Error(`Cannot copy ${odd.map((row) => row.name).join(", ")}`);
  const columns = await db.$queryRawUnsafe<(Column & { table: string })[]>(
    `SELECT c.relname::text AS "table", a.attname::text AS "name",
       format_type(a.atttypid, a.atttypmod) AS "type", a.attnotnull AS "notNull"
     FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
     WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
     ORDER BY c.relname COLLATE "C", a.attnum`,
  );
  const indexes = await db.$queryRawUnsafe<
    { table: string; primary: boolean; key: string[] | null; sql: string }[]
  >(
    `SELECT c.relname::text AS "table", i.indisprimary AS "primary", pg_get_indexdef(i.indexrelid) AS "sql",
       CASE WHEN i.indisprimary THEN ARRAY(SELECT a.attname::text FROM unnest(i.indkey) WITH ORDINALITY k(n, o)
         JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = k.n ORDER BY k.o) END AS "key"
     FROM pg_index i JOIN pg_class c ON c.oid = i.indrelid
     WHERE c.relnamespace = 'public'::regnamespace ORDER BY 1, 3`,
  );
  return [...new Set(columns.map((column) => column.table))].map((name) => ({
    name,
    columns: columns
      .filter((column) => column.table === name)
      .map(({ name, type, notNull }) => ({ name, type, notNull })),
    key: indexes.find((index) => index.table === name && index.primary)?.key ?? [],
    indexes: indexes.filter((i) => i.table === name && !i.primary).map((i) => i.sql),
  }));
}

type Described = Omit<TableInfo, "rows" | "hash">;

/** Rows as lists of values. A file is named by its fingerprint and size, and fetched on its own. */
async function readRows(db: Db, table: Described, from: number) {
  const values = table.columns.map((column) =>
    kindOf(table.name, column.type) === "bytes"
      ? `CASE WHEN ${q(column.name)} IS NULL THEN NULL ELSE json_build_object(
           'sha256', encode(sha256(${q(column.name)}), 'hex'), 'size', octet_length(${q(column.name)})) END`
      : q(column.name),
  );
  // A table without a key is read in the order it is stored, which a read-only copy cannot change.
  const order = table.key.length ? table.key.map((name) => `${q(name)}`).join(", ") : "ctid";
  const rows = await db.$queryRawUnsafe<{ row: unknown[] }[]>(
    `SELECT json_build_array(${values.join(", ")}) AS row FROM ${q(table.name)}
     ORDER BY ${order} LIMIT ${PAGE} OFFSET ${Math.max(0, Math.trunc(from))}`,
  );
  return rows.map(({ row }) => row);
}

async function measure(db: Db, table: Described): Promise<TableInfo> {
  const kinds = table.columns.map((column) => kindOf(table.name, column.type));
  const kept: Value[][] = [];
  for (;;) {
    const rows = await readRows(db, table, kept.length);
    for (const row of rows) {
      kept.push(
        row.map((value, at) =>
          kinds[at] === "bytes"
            ? ((value as { sha256: string } | null)?.sha256 ?? null)
            : toSqlite(kinds[at], value),
        ),
      );
    }
    if (rows.length < PAGE) break;
  }
  return { ...table, rows: kept.length, hash: fingerprint(kept) };
}

export async function answerHandover(question: Question): Promise<Buffer> {
  const json = (value: unknown) => Buffer.from(JSON.stringify(value));
  if (question.what === "settings") return json(movedSettings());
  return readOnly<Buffer>(async (db) => {
    const tables = await describe(db);
    if (question.what === "tables") {
      const measured: TableInfo[] = [];
      for (const table of tables) measured.push(await measure(db, table));
      return json(measured);
    }
    const table = tables.find((one) => one.name === question.table);
    if (!table) throw new Error("Unknown table");
    if (question.what === "rows") return json(await readRows(db, table, question.from));
    const column = table.columns.find((one) => one.name === question.column);
    if (!column || !table.key.length) throw new Error("Unknown file");
    const where = table.key.map((name, at) => `${q(name)} = $${at + 1}`).join(" AND ");
    const [piece] = await db.$queryRawUnsafe<{ data: Buffer }[]>(
      `SELECT substring(${q(column.name)} FROM ${Math.trunc(question.start) + 1}
         FOR ${Math.trunc(question.length)}) AS data FROM ${q(table.name)} WHERE ${where}`,
      ...question.key,
    );
    if (!piece) throw new Error("Unknown file");
    return Buffer.from(piece.data);
  });
}
