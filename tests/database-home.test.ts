import assert from "node:assert/strict";
import test from "node:test";
import { resolveDatabaseUrl, supabaseRuntimeUrl } from "../src/lib/database-home";

const OLD = "postgresql://u:p@ep-old.neon.tech/db";
const NEW = "postgres://u:p@aws-1-us-east-1.pooler.supabase.com:6543/postgres?sslmode=require";

test("the live database stays where it is until the switch", () => {
  assert.equal(
    resolveDatabaseUrl({ DATABASE_URL: OLD, MOVE_POSTGRES_PRISMA_URL: NEW }, "neon"),
    OLD,
  );
});

test("after the switch the Supabase connection is used, whatever its prefix", () => {
  const url = new URL(
    String(
      resolveDatabaseUrl(
        { DATABASE_URL: OLD, POSTGRES_PRISMA_URL: OLD, MOVE_POSTGRES_PRISMA_URL: NEW },
        "supabase",
      ),
    ),
  );
  assert.equal(url.hostname, "aws-1-us-east-1.pooler.supabase.com");
  assert.equal(url.searchParams.get("pgbouncer"), "true");
  assert.equal(url.searchParams.get("sslmode"), "require");
});

test("production and previews never fall back to the old database after the switch", () => {
  assert.throws(() =>
    resolveDatabaseUrl({ DATABASE_URL: OLD, VERCEL_ENV: "production" }, "supabase"),
  );
  const preview = resolveDatabaseUrl({ DATABASE_URL: OLD, VERCEL_ENV: "preview" }, "supabase");
  assert.equal(new URL(String(preview)).hostname, "127.0.0.1");
  assert.equal(resolveDatabaseUrl({ DATABASE_URL: "file:./ci.db" }, "supabase"), "file:./ci.db");
});

test("a look-alike host or two Supabase databases are refused", () => {
  assert.equal(
    supabaseRuntimeUrl({ X_POSTGRES_PRISMA_URL: "postgres://u:p@supabase.com.evil.test/db" }),
    null,
  );
  assert.throws(() =>
    supabaseRuntimeUrl({
      A_POSTGRES_PRISMA_URL: NEW,
      B_POSTGRES_PRISMA_URL: NEW.replace("aws-1", "aws-2"),
    }),
  );
});
