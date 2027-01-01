# Lethela on its own server

Gauta chose on 29 December 2026 to run Lethela and its database in the Milk Cyber Creatives hosting
package at Axxess, instead of on Neon. Axxess does not accept lethela.co.za there (domain limit), so
Vercel stays the front door: it passes visitors to `lethela.milkcybercreatives.co.za`. Visitors only
ever see www.lethela.co.za, and opening the other address directly sends them there.

## How it works

- **Updates:** nothing changes for us. Merging to `main` builds on Vercel, which also makes a package
  (`scripts/build-in-house-package.mjs`). The server collects it within five minutes, adds any new
  tables or columns, starts it, and checks it. If it does not work, the previous version comes back
  and the bad one is noted in `refused.txt`.
- **Database:** one SQLite file, `data/lethela.db`. New columns need a default or must be optional.
  Nothing is ever dropped automatically.
- **Backups:** one a day in `backups/`, the newest 14 kept (`in-house/tasks.ts`). To go back to one:
  stop the app in cPanel, move `data/lethela.db` and its `-wal` and `-shm` files aside, copy the
  backup to `data/lethela.db`, start the app.
- **Keys:** `private/settings.json`, readable by the hosting account only. `private/overrides.json`
  wins over it: put a changed value there, then restart. Values are read on start, never logged.
- **Every five minutes** cron runs `in-house/tasks.ts`; what it did is in `tasks.log`.

## The switch

`in-house/front-door.json` holds the server's address. Empty: Vercel runs the site itself. Filled in
and merged: Vercel passes visitors on (only the live site does; previews and tests never do). Emptying it again goes back to Neon, which is safe only until
new orders or accounts have been saved on the server.

## The move, in order

1. Done on 29 December: `in-house/install.cjs` set the server up, it made its own key pair, and the
   public half is in `in-house/server-key.json`. Gauta agreed that the live keys are copied there.
2. From 1 January 2027 (South African time) the server tries the whole copy every five minutes until
   it has worked once, and throws that trial away. The live site check prints how it went.
3. Fill in `front-door.json` and merge. Vercel then passes visitors on, so nothing writes to the old
   database any more. Visitors see "Lethela is moving house" for a few minutes.
4. The server collects that version, copies the settings and then every table and file, and compares
   fingerprints. It opens by itself once everything matches, and keeps trying if it does not.
5. Check the site, then empty `server-key.json` and remove `src/app/api/handover`.

If step 4 cannot finish, empty `front-door.json` and merge: the old site is back, unchanged.

First try, 1 January 2027: the copy matched and the server opened, but Axxess's own bot protection
showed visitors coming through Vercel a "One moment, please..." page, so the switch was undone within
the hour. The data copied then is still in `data/lethela.db` on the server and is not in use. Before
the next try, Axxess must let Vercel's visitors through, and that file must be moved aside, because
nothing is copied while it exists.

Nothing in Neon is changed or deleted by any of this.
