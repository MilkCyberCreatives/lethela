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

## Standing owner authorization (bounded; recorded 15 Dec 2026)

The owner authorizes Claude to complete **authorized development work** on its own judgment, without asking
about routine decisions:

- **Allowed without asking:**

  - inspect the repo and read-only service data;
  - edit on isolated branches, commit locally, and prepare reviewable diffs or draft PRs;
  - resolve ordinary, reversible blockers;
  - install reputable development dependencies when needed;
  - run meaningful tests with local or mock data, and fix failures.

  Choose maintainable, low-cost solutions that keep data and other developers' work intact. Record decisions,
  checks and open issues. Never invent business facts or claim success that wasn't verified. When one part is
  blocked, carry on with independent work.

- **Budget is zero for new services.** No paid upgrade, card-backed trial, purchase, subscription, or
  ownership/database migration until the owner changes the budget decision. Production services, data, keys
  and access are preserved.
- **Still needs explicit confirmation, or the owner doing it:**
  - new security-sensitive access grants;
  - destructive production actions;
  - live database cutovers;
  - consequential financial or legal actions;
  - messages to customers or anyone else (only within a scope the owner states explicitly);
- **Not covered:** impersonating the owner; approving Claude's own security or permission dialogs; bypassing a
  denied action; disabling approval or security controls. It is not approval for unknown future actions.
  Follow the platform's mandatory approval and authentication rules.
- **How to ask when it is necessary:** one concise, bundled request naming the exact action, the recipient or
  resource, the permissions, the cost or risk, and a recommendation.

## STRICT standing permission: push, merge, deploy (owner instruction, 15 Dec 2026)

The owner has given Claude **full permission to always push, merge and deploy** for this repository:

- **Push** commits to any branch of `MilkCyberCreatives/lethela`, and open, update and mark ready pull requests.
- **Merge** pull requests into `main`.
- **Deploy** to production. Merging to `main` deploys through the Vercel Git integration.

Do not ask the owner again before these actions. This replaces the earlier "hold for review" on the cron fix.

How to use it (quality gates Claude applies to itself, not requests for permission):

- Merge only when CI on the PR head is green and there is no merge conflict. Never skip, disable or weaken a
  check or test to get green.
- Keep each change in its own PR. Record the PR, merge commit and production result in the decision log.
- After a production deploy, check the live site (`/`, `/signin`, and the next scheduled live check). If
  production breaks, roll back by reverting the merge in a new PR right away and record it.

Unchanged by this permission (still need the owner's explicit confirmation or action):

- spending money: the budget for new services is zero (no paid plans, trials, purchases, subscriptions);
- ownership transfers and database moves or cutovers (deferred for budget);
- new security-sensitive access grants, and changes to production secrets or keys;
- destructive production data actions (deleting data, resetting or pushing schema to the production database);
- messages to customers, vendors, riders or anyone else outside an explicitly stated scope.

Platform-mandated approvals and security controls still apply and are never bypassed.

## Standing rules

1. Code deploys via push/merge are covered by the strict standing permission above. Everything else towards
   production stays read-only by default: no production database writes or migrations, provider changes,
   messages to customers/vendors/riders, purchases, access grants or transfers without explicit owner approval
   for that specific action.
2. Never print, commit or ask for secrets. Record env var **names** only.
3. Pushing any branch may trigger a Vercel preview build; merging to `main` deploys production. Both are
   covered by the strict standing permission above: no need to ask, but apply its quality gates.
4. Cron routes (`/api/cron/*`) send messages and change records. Do not call them by hand.
5. Values that must never change during migration: see section A of
   `docs/migration/03_TRANSFER_DEPENDENCY_CHECKLIST.md` (`BANK_DATA_ENCRYPTION_KEY`, `NEXTAUTH_SECRET`, …).
6. Keep facts and history separate: label each claim **verified (date, source)** or **historical/unverified**.
   A green GitHub Actions run, an approved account, a public launch flag or a cached page header is not
   proof of operations.

## Where things are

- Inventory and plan: `docs/INVENTORY_AND_MIGRATION_PLAN_2026-12-15.md`
- Migration runbooks: `docs/migration/01_…`, `02_…`, `03_…`
- Google listing (Business Profile, Search Console, no public address): `docs/GOOGLE_LISTING_CHECKLIST.md`
- Daily operating truth: the "Live site check" GitHub Actions run log (store/rider readiness and email errors).

## Update rule

After each task, append to the decision log at the end of
`docs/INVENTORY_AND_MIGRATION_PLAN_2026-12-15.md`: date, what changed, commit/PR/deployment, checks run,
provider effects, blockers, and the next owner action.
