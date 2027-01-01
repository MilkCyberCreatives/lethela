// How one PostgreSQL value is kept in the SQLite file. Used on both sides of the copy, so that the
// two can be compared row by row.
import crypto from "node:crypto";

export type Kind = "text" | "integer" | "real" | "boolean" | "time" | "time-text" | "bytes";
export type Column = { name: string; type: string; notNull: boolean };
export type TableInfo = {
  name: string;
  columns: Column[];
  key: string[];
  indexes: string[];
  rows: number;
  hash: string;
};
export type Value = string | number | null;

// These two tables write their time with SQL's CURRENT_TIMESTAMP, which SQLite keeps as text.
// Prisma writes every other time as milliseconds.
const TEXT_TIMES = new Set(["app_order_notification_logs", "app_product_drafts"]);

export function kindOf(table: string, type: string): Kind {
  if (/^(smallint|integer|bigint)$/.test(type)) return "integer";
  if (/^(double precision|real)$/.test(type)) return "real";
  if (type === "boolean") return "boolean";
  if (type === "bytea") return "bytes";
  if (/^timestamp/.test(type)) return TEXT_TIMES.has(table) ? "time-text" : "time";
  if (/^(text|uuid|character varying|character)/.test(type) && !type.endsWith("[]")) return "text";
  throw new Error(`Cannot copy ${table}: unknown column type ${type}`);
}

export const SQLITE_TYPE: Record<Kind, string> = {
  text: "TEXT",
  integer: "INTEGER",
  real: "REAL",
  boolean: "BOOLEAN",
  time: "DATETIME",
  "time-text": "DATETIME",
  bytes: "BLOB",
};

/**
 * The same index for SQLite. One that only makes PostgreSQL faster (such as its word search) is left
 * out: it holds no data. A unique one is a rule about the data, so it must come across or stop the copy.
 */
export function toSqliteIndex(table: string, definition: string): string | null {
  const parts = /^CREATE (UNIQUE )?INDEX (\S+) ON \S+ USING btree (\([^()]+\))$/.exec(definition);
  if (parts) {
    const name = parts[2].replace(/^"|"$/g, "");
    return `CREATE ${parts[1] ?? ""}INDEX IF NOT EXISTS "${name}" ON "${table}" ${parts[3]}`;
  }
  if (/^CREATE INDEX /.test(definition)) return null;
  throw new Error(`Cannot copy this rule: ${definition}`);
}

/** A value as PostgreSQL's JSON prints it, turned into what SQLite keeps. */
export function toSqlite(kind: Kind, value: unknown): Value {
  if (value === null || value === undefined) return null;
  if (kind === "boolean") return value ? 1 : 0;
  if (kind === "time" || kind === "time-text") {
    const printed = String(value);
    const time = Date.parse(/(Z|[+-]\d\d(:?\d\d)?)$/.test(printed) ? printed : `${printed}Z`);
    if (Number.isNaN(time)) throw new Error("Unreadable time");
    return kind === "time" ? time : new Date(time).toISOString().slice(0, 19).replace("T", " ");
  }
  if (kind === "integer" || kind === "real") {
    const number = Number(value);
    if (kind === "integer" && !Number.isSafeInteger(number)) throw new Error("Number too large");
    return number;
  }
  return String(value);
}

/** One fingerprint for a whole table, whatever order its rows come in. */
export function fingerprint(rows: Value[][]) {
  const lines = rows.map((row) => JSON.stringify(row)).sort();
  return crypto.createHash("sha256").update(lines.join("\n")).digest("hex");
}
