# 02 — Database discovery, backup and restore-validation runbook

Status: **prepared 15 Dec 2026, not executed.** Nothing in this runbook has been run against production.
Goal: Lethela owns the production database with **no data loss and no website interruption**.

Hard rules:

- Production is **read-only** throughout discovery and backup. Never run `npm run db:push`, `db:migrate`,
  `db:deploy`, `db:seed`, `security:encrypt-bank-data`, the "Provision production database schema" workflow,
  or `prisma migrate reset` against production.
- Never print, paste, commit or upload `DATABASE_URL` or any credential. Steps that need the connection string
  are done by the source owner on a trusted machine (or the provider console), not in a Claude chat.
- Restores go only into an **isolated** database/branch with no connection to the live site.
- `BANK_DATA_ENCRYPTION_KEY` encrypts bank account numbers stored in `Vendor` and `RiderApplication`. A
  database copy without that exact key has **unreadable bank data**. The key must stay with the data and must
  never be rotated during the migration.

## D — Discovery (who and what is the production database?)

D1. **Database type (no secrets).** An admin signs in at `https://www.lethela.co.za/admin` and opens
`/api/ops/health`. Record `database.provider` (`postgresql` or `sqlite`), `persistent`, `scalable` and
`storage.provider`. (Anonymous requests correctly get 401.)

D2. **Which env var wins.** In Vercel (S-VC → project `lethela` → Settings → Environment Variables), record for the
**Production** environment only the _names_ present: `DATABASE_URL`, `DATABASE_PROVIDER`, and any
integration-injected names (for example `POSTGRES_URL`, `POSTGRES_PRISMA_URL`, `DATABASE_URL_UNPOOLED`,
`PGHOST`). The app reads only `DATABASE_URL` (+ optional `DATABASE_PROVIDER`), so its value is the real target.
Record whether `DATABASE_URL` was added manually or by an integration (the dashboard shows the source).

D3. **Host only, never the full string.** The source owner reads the `DATABASE_URL` hostname in the dashboard
(click to reveal, read the part after `@` and before `/`, then hide it again). Record just the host pattern:

- `*.neon.tech` (and whether it contains `-pooler`): Neon
- `*.supabase.co` / `*.pooler.supabase.com`: Supabase Postgres
- `*.postgres.vercel-storage.com`: legacy Vercel Postgres (Neon-backed)
- anything else: record the provider name only

If the CLI is used instead, extract the host without printing the rest:

```bash
node -e 'const u=new URL(process.env.DATABASE_URL);console.log(u.protocol,u.hostname,u.pathname)'
```

This runs on the source owner's machine after `vercel env pull`. Delete the pulled file afterwards.

D4. **Ownership.** Open the database from Vercel → Storage (if it is a Marketplace resource it is listed there and
links to the provider console). Record: provider org/account, project ID, region, plan, branch and database
name, compute size, **backup/PITR retention**, who is billed (Vercel or the provider directly).

D5. **Schema state.** Record the latest production SQL applied. The repo's history is in
`prisma/production-migrations/` (latest `20260903_google_oauth.sql`). Schema changes have been applied with
`prisma db push`, so there is no `_prisma_migrations` history to rely on. Capture a schema-only dump (B2) and
diff it against `prisma/schema.postgresql.prisma` in an isolated restore (R4).

D6. **Other writers.** List everything that connects: the Vercel project (Production, and Preview **if previews
share the production `DATABASE_URL`**: check D2 per environment), GitHub workflows (`provision-production-db`
uses `vercel pull`), local developer `.env` files, the Prisma Studio habit, and any external tools.
**If Preview uses the production database, every preview build or test can write to production: record it as
a risk.**

## B — Backup (read-only on production)

B1. **Provider snapshot first** (instant and no load): for Neon, create a **branch** from the current point in time,
named `backup-YYYYMMDD-pre-migration` (a branch is a copy-on-write snapshot; it does not affect the primary).
For other providers, take a manual backup/snapshot in the console. Record its ID and timestamp.

B2. **Logical dump** (portable, provider-independent), on a trusted machine, using the **unpooled/direct** host:

```bash
pg_dump --format=custom --no-owner --no-privileges --file=lethela-YYYYMMDD.dump "$DATABASE_URL"
pg_dump --schema-only --no-owner --file=lethela-YYYYMMDD-schema.sql "$DATABASE_URL"
sha256sum lethela-YYYYMMDD.dump > lethela-YYYYMMDD.dump.sha256
```

Use a `pg_dump` major version ≥ the server's version. The dump contains personal data, password hashes and
encrypted bank numbers: store it encrypted, in Lethela-owned storage only, never in Git, chat or a shared
drive folder. Record location, size and checksum (not contents).

B3. **Baseline counts** (read-only query, run in the provider SQL console or psql). Record the numbers only:

```sql
SELECT 'User' t, count(*) FROM "User" UNION ALL
SELECT 'Vendor', count(*) FROM "Vendor" UNION ALL
SELECT 'Product', count(*) FROM "Product" UNION ALL
SELECT 'Item', count(*) FROM "Item" UNION ALL
SELECT 'OperatingHour', count(*) FROM "OperatingHour" UNION ALL
SELECT 'Order', count(*) FROM "Order" UNION ALL
SELECT 'OrderItem', count(*) FROM "OrderItem" UNION ALL
SELECT 'RiderApplication', count(*) FROM "RiderApplication" UNION ALL
SELECT 'Account', count(*) FROM "Account" UNION ALL
SELECT 'Notification', count(*) FROM "Notification" UNION ALL
SELECT 'app_order_notification_logs', count(*) FROM app_order_notification_logs;
SELECT max("createdAt") FROM "Order";
```

The full model list is in `prisma/schema.postgresql.prisma` (26 models; two map to `app_rate_limits` and
`app_order_notification_logs`). Count every table for the final acceptance.

## R — Restore validation (isolated)

R1. Create an **isolated** target: a new Neon branch/project, or a scratch Postgres in a Lethela-owned account.
It must not be referenced by any Vercel environment.

R2. `pg_restore --no-owner --no-privileges --dbname="$ISOLATED_URL" lethela-YYYYMMDD.dump`. Record the duration and
any errors.

R3. Re-run B3 against the restore; every count must match the baseline taken at the same snapshot time.

R4. Schema check: `pg_dump --schema-only` the restore and diff it with the B2 schema file (must be identical apart
from ownership). Separately, compare it to `prisma/schema.postgresql.prisma` with
`npx prisma migrate diff --from-url "$ISOLATED_URL" --to-schema-datamodel prisma/schema.postgresql.prisma --script`
(read-only; it prints SQL and applies nothing). Record any drift; do not "fix" production with `db push`.

R5. App-level check, optional but recommended: run the app locally or in a **protected preview that is not
connected to production** with `DATABASE_URL` = the isolated restore and the **same**
`BANK_DATA_ENCRYPTION_KEY`. Turn off outbound messaging for this run (do not set `RESEND_API_KEY`, `TWILIO_*`,
`PUSHER_*`; set `PROFILE_NUDGES_ENABLED=false`, `DAILY_BRIEF_ENABLED=false`, `APPROVAL_BROADCAST_ENABLED=false`).
Check: admin sign-in, the vendor list and the readiness counts match the live check (6 stores / 3 riders on
15 Dec), one order page renders, and a bank number decrypts in the admin view. Do not trigger any cron route.

R6. Record evidence, then set `DATABASE_RESTORE_TESTED_AT` in production **only** with owner approval, and only
from this real result.

## T — Ownership transfer (preferred; keeps the endpoint)

Pick the path that matches D4:

- **Vercel Marketplace resource connected to the project:** it should move with the Vercel project transfer.
  The transfer response lists `transferredStoreIds` and `resourceTransferErrors`. Confirm with the provider
  and Vercel support **before** the transfer that the connection string stays the same.
- **Provider account owned directly (for example Neon org):** use the provider's project-transfer feature to
  move the project into a Lethela-owned organisation. The host, roles and data stay the same; only billing
  and the members change. Confirm in the provider docs, for the current plan, that endpoints are preserved.
- **Transfer not supported:** fall back to a copy migration (below). This is the only path with any risk of
  downtime.

Before any transfer: B1–B3 and R1–R4 done; the owner has signed off; a rollback note says who can undo the
transfer.

After the transfer: `/api/ops/health` still reports `postgresql`/persistent; B3 counts unchanged; one admin
page and one public store page load; check Vercel runtime errors for 30 minutes.

## C — Copy migration (fallback only; needs a separate written approval)

1. Rehearse R1–R5 end to end and time it.
2. Announce a short maintenance window; pause ordering (owner decides how: launch-mode/readiness controls, not
   ad-hoc code).
3. Stop writers: disable the GitHub cron workflows (order sweep, daily agents, visitor report) and confirm the
   Vercel cron schedule. Ozow callbacks must not be lost: do this only when there are no unpaid pending
   orders, or reconcile them afterwards from the Ozow portal.
4. Final `pg_dump` → restore → B3 counts must match.
5. Change the Production `DATABASE_URL` to the new database and redeploy the **same commit** (no code changes in
   the same step).
6. Verify (as in T). Rollback = restore the old `DATABASE_URL` and redeploy. Writes made after the cutover would
   then have to be copied back, so keep the window short and the old database untouched and read-only for at
   least 14 days.

## Unknowns to close

Provider; account and billing owner; plan and PITR window; whether Preview shares production; restore
never tested (as far as the evidence shows); whether `BANK_DATA_ENCRYPTION_KEY` is backed up anywhere outside
Vercel. **If that key exists only in Vercel, export it to the owner's password manager before any transfer.**
