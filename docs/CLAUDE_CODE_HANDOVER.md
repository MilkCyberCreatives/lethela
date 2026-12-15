# Claude Code handover — read this before working on Lethela

Short, durable instructions for any future Claude Code session (or developer) on this repository.
`AGENTS.md` and `CLAUDE.md` still apply. This file does not replace them.

## Where work happens

- **Claude Code cloud sessions** work on a fresh clone of `MilkCyberCreatives/lethela` at `/home/user/lethela`
  in a temporary cloud container. Only what is committed and pushed survives the session.
- The cloud environment named **`lethela`** (personal, created 15 Dec 2026) allows HTTP to
  `www.lethela.co.za` and `lethela.co.za` for read-only checks. Other hosts are blocked unless the owner approves.
- **Separate, not available to cloud sessions:**
  - the owner's Windows folder `C:\Users\milkc\OneDrive\Desktop\Milk Cyber Creatives\Lethela` (business assets,
    including sensitive documents; its `Website` subfolder is an old WordPress template, not this app). Do not
    bulk upload it.
  - the claude.ai chat Project (business context and older chat history). Nothing from it migrates
    automatically; share individual non-sensitive files on purpose when needed.

## Identities and access (as of 15 Dec 2026)

- GitHub: `letheladeliveries-source` with push/triage, not admin. The repo is owned by the personal account
  `MilkCyberCreatives`.
- Vercel MCP: `letheladeliveries-2100`, team "Lethela" (Hobby, empty). **Production is in the Milk Cyber team
  and is not visible** to this login. Do not call `authorize_team_access` or accept transfers without owner
  approval.
- Every other provider (database, storage, Resend, Ozow, Twilio, Pusher, Sentry, Google, DNS) is unverified.
  See `docs/migration/01_SOURCE_OWNER_ACCESS_CHECKLIST.md`.
- **Ownership migration is deferred for budget** (owner decision, 15 Dec 2026). Develop against the existing
  repo, Vercel project and database. Do not start transfers, trials, paid plans or paid invitations. Missing
  memberships must not block repository development.

## Standing rules

1. Read-only by default. No deploys, database writes or migrations, provider changes, messages to
   customers/vendors/riders, purchases, access grants or transfers without explicit owner approval for that
   specific action.
2. Never print, commit or ask for secrets. Record env var **names** only.
3. Pushing **any** branch may trigger a Vercel preview build on the Git-connected project. Ask before pushing.
4. Cron routes (`/api/cron/*`) send messages and change records. Do not call them by hand.
5. Values that must never change during migration: see section A of
   `docs/migration/03_TRANSFER_DEPENDENCY_CHECKLIST.md` (`BANK_DATA_ENCRYPTION_KEY`, `NEXTAUTH_SECRET`, …).
6. Keep facts and history separate: label each claim **verified (date, source)** or **historical/unverified**.
   A green GitHub Actions run, an approved account, a public launch flag or a cached page header is not
   proof of operations.

## Where things are

- Inventory and plan: `docs/INVENTORY_AND_MIGRATION_PLAN_2026-12-15.md`
- Migration runbooks: `docs/migration/01_…`, `02_…`, `03_…`
- Daily operating truth: the "Live site check" GitHub Actions run log (store/rider readiness and email errors).

## Update rule

After each task, append to the decision log at the end of
`docs/INVENTORY_AND_MIGRATION_PLAN_2026-12-15.md`: date, what changed, commit/PR/deployment, checks run,
provider effects, blockers, and the next owner action.
