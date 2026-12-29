import { PrismaClient, type Prisma } from "@prisma/client";

// Copies a whole PostgreSQL database into an empty one, once. The old database is opened read only
// and is never changed. Everything on the new side happens in one transaction: either every row
// arrives and matches, or nothing is kept.

type Db = Prisma.TransactionClient;
export type MoveResult =
  | { status: "already-done" | "busy" }
  | { status: "moved"; tables: number; rows: number };

const MARKER = "app_database_move";
const TIMEOUT_MS = 280_000;
const LOCK = 7_310_226;

const q = (name: string) => `"${name.replace(/"/g, '""')}"`;
const lit = (value: string) => `'${value.replace(/'/g, "''")}'`;

async function prepareSession(db: Db) {
  // Same settings on both sides, so equal rows always print as equal text.
  await db.$executeRawUnsafe(`SET LOCAL TIME ZONE 'UTC'`);
  await db.$executeRawUnsafe(`SET LOCAL datestyle = 'ISO, MDY'`);
  await db.$executeRawUnsafe(`SET LOCAL extra_float_digits = 1`);
  await db.$executeRawUnsafe(`SET LOCAL bytea_output = 'hex'`);
  await db.$executeRawUnsafe(`SET LOCAL search_path = public`);
  await db.$executeRawUnsafe(`SET LOCAL statement_timeout = ${TIMEOUT_MS}`);
}

async function listTables(db: Db) {
  const rows = await db.$queryRawUnsafe<{ name: string }[]>(
    `SELECT c.relname::text AS name FROM pg_class c
     WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r','p') ORDER BY c.relname COLLATE "C"`,
  );
  return rows.map((row) => row.name).filter((name) => name !== MARKER);
}

/** Stops on anything this copy does not know how to recreate, instead of leaving it behind. */
async function refuseUnsupported(db: Db) {
  const rows = await db.$queryRawUnsafe<{ what: string }[]>(`
    SELECT ('relation ' || c.relname)::text AS what FROM pg_class c
      WHERE c.relnamespace = 'public'::regnamespace AND c.relkind NOT IN ('r','i')
    UNION ALL SELECT ('type ' || t.typname)::text FROM pg_type t
      WHERE t.typnamespace = 'public'::regnamespace AND t.typtype IN ('e','d','r')
    UNION ALL SELECT ('trigger ' || g.tgname)::text FROM pg_trigger g JOIN pg_class c ON c.oid = g.tgrelid
      WHERE c.relnamespace = 'public'::regnamespace AND NOT g.tgisinternal
    UNION ALL SELECT ('generated column ' || a.attname)::text FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
      WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND (a.attgenerated <> '' OR a.attidentity <> '')`);
  if (rows.length) throw new Error(`Cannot copy: ${rows.map((row) => row.what).join(", ")}`);
}

type Definitions = { tables: string[]; indexes: string[]; constraints: string[] };

async function readDefinitions(db: Db): Promise<Definitions> {
  const columns = await db.$queryRawUnsafe<
    { table: string; column: string; type: string; required: boolean; fallback: string | null }[]
  >(`
    SELECT c.relname::text AS "table", a.attname::text AS "column",
      format_type(a.atttypid, a.atttypmod) AS "type", a.attnotnull AS "required",
      pg_get_expr(d.adbin, d.adrelid) AS "fallback"
    FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
    LEFT JOIN pg_attrdef d ON d.adrelid = c.oid AND d.adnum = a.attnum
    WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
    ORDER BY c.relname COLLATE "C", a.attnum`);
  const byTable = new Map<string, string[]>();
  for (const row of columns) {
    if (row.table === MARKER) continue;
    const line = `${q(row.column)} ${row.type}${row.fallback ? ` DEFAULT ${row.fallback}` : ""}${row.required ? " NOT NULL" : ""}`;
    byTable.set(row.table, [...(byTable.get(row.table) ?? []), line]);
  }
  const constraints = await db.$queryRawUnsafe<{ sql: string }[]>(`
    SELECT format('ALTER TABLE %I ADD CONSTRAINT %I %s', c.relname, k.conname, pg_get_constraintdef(k.oid)) AS sql
    FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid
    WHERE c.relnamespace = 'public'::regnamespace AND c.relname <> '${MARKER}' AND k.contype IN ('p','u','c','f','x')
    ORDER BY (k.contype = 'f'), c.relname COLLATE "C", k.conname COLLATE "C"`);
  const indexes = await db.$queryRawUnsafe<{ sql: string }[]>(`
    SELECT pg_get_indexdef(i.indexrelid) AS sql FROM pg_index i JOIN pg_class c ON c.oid = i.indrelid
    WHERE c.relnamespace = 'public'::regnamespace AND c.relname <> '${MARKER}'
      AND NOT EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conindid = i.indexrelid AND k.contype IN ('p','u','x'))
    ORDER BY 1`);
  return {
    tables: [...byTable].map(([name, lines]) => `CREATE TABLE ${q(name)} (${lines.join(", ")})`),
    indexes: indexes.map((row) => row.sql),
    constraints: constraints.map((row) => row.sql),
  };
}

async function fingerprint(db: Db, table: string) {
  const [row] = await db.$queryRawUnsafe<{ rows: number; hash: string }[]>(
    `SELECT count(*)::int AS rows, md5(coalesce(string_agg(h, '' ORDER BY h COLLATE "C"), '')) AS hash
     FROM (SELECT md5(t::text) AS h FROM ${q(table)} t) x`,
  );
  return row;
}

async function copyRows(source: Db, target: Db, table: string) {
  const [{ files }] = await source.$queryRawUnsafe<{ files: boolean }[]>(
    `SELECT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = ${lit(q(table))}::regclass
       AND atttypid = 'bytea'::regtype AND NOT attisdropped) AS files`,
  );
  const size = files ? 4 : 500;
  for (let offset = 0; ; offset += size) {
    // Rows travel as text that JavaScript never parses, so no number or time can be rounded.
    const [batch] = await source.$queryRawUnsafe<{ rows: number; data: string | null }[]>(
      `SELECT count(*)::int AS rows, json_agg(x)::text AS data
       FROM (SELECT * FROM ${q(table)} ORDER BY ctid LIMIT ${size} OFFSET ${offset}) x`,
    );
    if (batch.rows > 0) {
      await target.$executeRawUnsafe(
        `INSERT INTO ${q(table)} SELECT * FROM json_populate_recordset(NULL::${q(table)}, $1::text::json)`,
        batch.data,
      );
    }
    if (batch.rows < size) return;
  }
}

/** Supabase can publish the public schema on the web. Nothing of Lethela may be readable there. */
async function closeWebAccess(db: Db, tables: string[]) {
  for (const table of tables) {
    await db.$executeRawUnsafe(`ALTER TABLE ${q(table)} ENABLE ROW LEVEL SECURITY`);
  }
  const roles = await db.$queryRawUnsafe<{ name: string }[]>(
    `SELECT rolname::text AS name FROM pg_roles WHERE rolname IN ('anon','authenticated')`,
  );
  for (const { name } of roles) {
    await db.$executeRawUnsafe(`REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ${q(name)}`);
    // Tables the site creates later stay closed too.
    await db.$executeRawUnsafe(
      `ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM ${q(name)}`,
    );
  }
}

async function hasMarker(db: Pick<Db, "$queryRawUnsafe">) {
  const [row] = await db.$queryRawUnsafe<{ done: boolean }[]>(
    `SELECT to_regclass('public.${MARKER}') IS NOT NULL AS done`,
  );
  return row.done;
}

/** Clears what the running site may have created before the copy. Never clears real accounts. */
async function clearTarget(db: Db) {
  const tables = await listTables(db);
  if (tables.includes("User")) {
    const [row] = await db.$queryRawUnsafe<{ used: boolean }[]>(
      `SELECT EXISTS (SELECT 1 FROM "User") AS used`,
    );
    if (row.used) throw new Error("The new database already holds accounts. Nothing was copied.");
  }
  for (const table of tables) await db.$executeRawUnsafe(`DROP TABLE ${q(table)} CASCADE`);
}

export async function moveDatabase(sourceUrl: string, targetUrl: string): Promise<MoveResult> {
  const from = new URL(sourceUrl);
  const to = new URL(targetUrl);
  if (from.host === to.host && from.pathname === to.pathname) {
    throw new Error("The old and new database are the same.");
  }
  const target = new PrismaClient({ datasources: { db: { url: targetUrl } } });
  const source = new PrismaClient({ datasources: { db: { url: sourceUrl } } });
  const limits = { maxWait: 20_000, timeout: TIMEOUT_MS };
  try {
    if (await hasMarker(target)) return { status: "already-done" };
    return await source.$transaction(async (old) => {
      // One unchanging, read-only view of the old database for the whole copy.
      await old.$executeRawUnsafe(`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`);
      await prepareSession(old);
      await refuseUnsupported(old);
      const tables = await listTables(old);
      if (!tables.includes("User")) throw new Error("The old database has no accounts table.");
      const definitions = await readDefinitions(old);

      return target.$transaction(async (next): Promise<MoveResult> => {
        const [{ mine }] = await next.$queryRawUnsafe<{ mine: boolean }[]>(
          `SELECT pg_try_advisory_xact_lock(${LOCK}) AS mine`,
        );
        if (!mine) return { status: "busy" };
        if (await hasMarker(next)) return { status: "already-done" };
        await prepareSession(next);
        await clearTarget(next);
        for (const sql of definitions.tables) await next.$executeRawUnsafe(sql);

        let rows = 0;
        for (const table of tables) {
          await copyRows(old, next, table);
          const before = await fingerprint(old, table);
          const after = await fingerprint(next, table);
          if (before.rows !== after.rows || before.hash !== after.hash) {
            throw new Error(`${table} does not match after copying. Nothing was kept.`);
          }
          rows += after.rows;
        }
        for (const sql of definitions.constraints) await next.$executeRawUnsafe(sql);
        for (const sql of definitions.indexes) await next.$executeRawUnsafe(sql);
        const copied = JSON.stringify(await readDefinitions(next));
        if (copied !== JSON.stringify(definitions)) {
          throw new Error("The new tables are not built like the old ones. Nothing was kept.");
        }
        await next.$executeRawUnsafe(
          `CREATE TABLE ${MARKER} (moved_at TIMESTAMPTZ NOT NULL, tables INTEGER NOT NULL, rows INTEGER NOT NULL)`,
        );
        await next.$executeRawUnsafe(
          `INSERT INTO ${MARKER} VALUES (now(), ${tables.length}, ${rows})`,
        );
        await closeWebAccess(next, [...tables, MARKER]);
        return { status: "moved", tables: tables.length, rows };
      }, limits);
    }, limits);
  } finally {
    await Promise.all([source.$disconnect(), target.$disconnect()]);
  }
}

/** Says only whether a database answers, so a new connection can be tried before the switch. */
export async function databaseAnswers(url: string) {
  const client = new PrismaClient({ datasources: { db: { url } } });
  try {
    await client.$queryRawUnsafe(`SELECT 1 AS ok`);
    return true;
  } catch {
    console.error("[database-move] a new database connection did not answer");
    return false;
  } finally {
    await client.$disconnect();
  }
}
