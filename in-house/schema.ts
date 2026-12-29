// Gives the SQLite file whatever tables, columns and indexes the code needs. It only ever adds.
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const names = (db: DatabaseSync, type: "table" | "index") =>
  new Set(
    db
      .prepare("SELECT name FROM sqlite_master WHERE type = ?")
      .all(type)
      .map((row) => String(row.name)),
  );

const columns = (db: DatabaseSync, table: string) =>
  db.prepare("SELECT * FROM pragma_table_info(?)").all(table) as {
    name: string;
    type: string;
    notnull: number;
    dflt_value: string | null;
  }[];

/** Adds what is missing and says what it added. `sql` is Prisma's full schema for a new database. */
export function addMissing(db: DatabaseSync, sql: string) {
  const added: string[] = [];
  const statements = sql
    .replace(/^--.*$/gm, "")
    .split(/;\s*(?:\n|$)/)
    .map((part) => part.trim())
    .filter(Boolean);
  const tables = names(db, "table");
  const indexes = names(db, "index");
  const wanted = new DatabaseSync(":memory:");
  wanted.exec("PRAGMA foreign_keys = OFF");
  db.exec("BEGIN IMMEDIATE");
  try {
    for (const statement of statements) {
      wanted.exec(statement);
      const [, unique, name] =
        /^CREATE (TABLE|UNIQUE INDEX|INDEX) "([^"]+)"/.exec(statement) ??
        (() => {
          throw new Error(`Unexpected statement: ${statement.slice(0, 60)}`);
        })();
      if (unique !== "TABLE") {
        if (indexes.has(name)) continue;
        db.exec(statement);
        added.push(name);
        continue;
      }
      if (!tables.has(name)) {
        db.exec(statement);
        added.push(name);
        continue;
      }
      const present = new Set(columns(db, name).map((column) => column.name));
      for (const column of columns(wanted, name)) {
        if (present.has(column.name)) continue;
        const fallback = column.dflt_value;
        // SQLite cannot add a column whose default is "now"; Prisma fills those in itself.
        const plain = fallback !== null && !/CURRENT_TIMESTAMP/i.test(fallback);
        if (column.notnull && !plain) {
          throw new Error(`${name}.${column.name} needs a default before it can be added`);
        }
        db.exec(
          `ALTER TABLE "${name}" ADD COLUMN "${column.name}" ${column.type}` +
            (column.notnull ? " NOT NULL" : "") +
            (plain ? ` DEFAULT ${fallback}` : ""),
        );
        added.push(`${name}.${column.name}`);
      }
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return added;
}

export function readSchema(release: string) {
  return fs.readFileSync(path.join(release, "in-house", "schema.sql"), "utf8");
}

export function openDatabase(file: string) {
  const db = new DatabaseSync(file);
  // WAL lets pages be read while an order is being saved.
  db.exec("PRAGMA busy_timeout = 15000; PRAGMA journal_mode = WAL");
  return db;
}
