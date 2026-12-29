# Moving the live database off Neon

Prepared 29 December 2026. **Not switched on.** The live site still uses Neon.

Why: Neon's free plan stops the database after 100 compute hours a month, and it did on 26 December.
Supabase's free plan has no published hour limit. Its limits are 500 MB of data (Lethela had about 39 MB), 5 GB
of traffic a month, a pause after a week without use, and **no automatic backups**.

## How it works

- `DATABASE_HOME` in `src/lib/database-home.ts` is the switch. The Supabase connection is recognised by
  its host, so the prefix chosen in Vercel does not matter.
- `/api/cron/database-move` copies everything once (`src/server/database-move.ts`): tables, rows,
  uploaded files, keys and indexes. Neon is opened read only. Each table's rows must match by
  fingerprint, or the whole copy is undone. It refuses a database that already holds accounts.
- Supabase's web access (`anon`, `authenticated`) is closed on every table, now and for later ones.

## Steps

1. Owner: add a free Supabase database to the Vercel project `lethela` (Storage, Create, Supabase),
   region us-east-1, **Production only**, with a custom prefix such as `MOVE`, because Neon uses the
   plain names.
2. Deploy, then open `/api/cron/database-move`. It must say `new database answers` before going on.
   That tries both connections from the live project and reads nothing.
3. Merge the switch while Neon is still paused. Nobody can then write to the old database, so nothing
   can be missed. The site stays down, as it already is, until the copy has run.
4. When Neon answers again (1 January, or after an upgrade), call `/api/cron/database-move`. It answers
   `moved` once, then `already-done`.
5. Check: `/api/ops/readiness` answers, Klipfontein Tavern is hidden, sign-in works, photos load.

If Neon wakes before step 3, close sign-up and ordering before switching, or changes made between the
copy and the switch are lost.

## After the switch

- Preview builds get no database. They never fall back to Neon.
- "Provision production database schema" refuses to run, because it reads the old `DATABASE_URL`.

## Going back

Set `DATABASE_HOME` to `"neon"`. Neon keeps everything as it was at the copy; anything saved on
Supabase after that is not in Neon. Do not delete the Neon project until the owner agrees.

## Still open

- Supabase's connection has not been tried yet. The copy was rehearsed between two local databases.
- A daily protected backup must run before ordering opens, because the free plan has none.
