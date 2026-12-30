# Lethela Deliveries — inventory and ownership-migration plan

Prepared 15 December 2026 (SAST) in a Claude Code cloud session. Read-only: no deploys, database
operations, provider changes, messages, purchases or access grants were made. No secret values were read.

Chat history and Claude project attachments did **not** migrate into this session automatically. The two
handover files were uploaded here by hand and are treated as historical context.

## 1. Verified today (source and time)

| Fact                                                                                                                                                                                                                                                                                                                                 | Evidence                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------- |
| Repo `MilkCyberCreatives/lethela` is **public**, owned by a personal **User** account; default branch `main`                                                                                                                                                                                                                         | GitHub API, 15 Dec                        |
| `main` = `9c7ff51` "Rate delivered orders, order again, share tracking and get help (#90)", committed 6 Nov 2026; no commits since                                                                                                                                                                                                   | GitHub API + local clone                  |
| GitHub identity in this session: `letheladeliveries-source`, with **push and triage, not admin**. It cannot change settings, Actions secrets, or transfer the repo                                                                                                                                                                   | GitHub API `permissions`                  |
| 9 open PRs, all bot-made (8 Dependabot, 1 `vercel[bot]` from July); about 70 branches, many stale (`agent/*`, `codex/*`, `openai/*`, `claude/*`, `noop-temp*`). No human PR is open. **This does not show all developer work:** local, unpushed or fork work is invisible here, so ask developers directly                           | GitHub API                                |
| Vercel MCP **works in this Code session**. It signs in as `letheladeliveries-2100` (Hobby plan, created recently), whose only team is **"Lethela"** (`team_QxcYiD9xvgnFbFt4koLUemmH`)                                                                                                                                                | `get_auth_user`, `list_teams`             |
| The Lethela Vercel team has **0 projects**. The production project `prj_fQ9srYuFRdvq4rldmokUAL0S7TzN` is in team `milk-cyber-creatives-projects` (`team_BLcgVmtxwgxliRt0sECEsRdI`), and the Lethela login gets **403** there. **Nothing has transferred**                                                                            | `list_projects`, `get_project`            |
| `www.lethela.co.za` → HTTP 200, served by Vercel (iad1). The homepage is a cached copy whose `Date` header is still **13 Dec 18:15 UTC** (was `STALE`, then `HIT`). A cache `Date` alone does **not** prove that revalidation fails; check runtime logs once there is Viewer access. The apex `lethela.co.za` redirects 307 to `www` | curl, 15 Dec 15:56 UTC                    |
| `/api/ops/health` and `/api/ops/launch-readiness` → 401 "Admin sign-in and security verification are required" (correct protection)                                                                                                                                                                                                  | curl                                      |
| The homepage copy says "Now open in Klipfontein View"                                                                                                                                                                                                                                                                                | homepage HTML                             |
| **Live readiness (today's scheduled run):** stores **0 of 6** can take orders (missing hours 6, menu 5, name/phone 4, address 4); riders **0 of 3** can deliver (missing area 3, agreement 3, vehicle type 2)                                                                                                                        | Actions "Live site check" run 49441624160 |
| **Email still failing:** last profile-reminder error 13 Dec 10:13 UTC: Resend says "lethela.co.za domain is not verified"; 0 reminders ever sent                                                                                                                                                                                     | same run                                  |
| Scheduled workflows (order sweep, daily agents, visitor report, live check, Lighthouse) all report success up to 15 Dec                                                                                                                                                                                                              | Actions API                               |
| `/vendors/kasie-market` returns 404 in the live check (it is a store link in the check)                                                                                                                                                                                                                                              | same run                                  |

## 2. Historical / unverified (do not repeat as current)

- Production deployment `dpl_6tZbUmEC77…` built from `main` on 6 Nov. It is probably still live, since `main` has not moved, but this session cannot see the Milk Cyber team to confirm.
- Neon `lethela-postgres` as the production database (seen 3 Dec). Who owns it, which plan, its backups/PITR and the current `DATABASE_URL` target are unverified.
- The Supabase storage project and private bucket; `UPLOAD_STORAGE` value in production.
- Ozow live/test mode, merchant account owner; Twilio, Pusher, Sentry, Google Cloud owners.
- Registrar and DNS administrator for `lethela.co.za` (nameservers previously `main.nameserver1-4.co.za`).
- Vercel Hobby limits on the Milk Cyber scope until 1 Jan 2027; current usage.
- Any completed paid order. No evidence of one; today's readiness data (0 operable stores/riders) suggests none is possible right now.

## 3. Architecture and commands (from source at `9c7ff51`)

- Next.js 16.4.2 App Router (built with `--webpack`), React 19.2.8, TypeScript 5.6.2, Tailwind 3.4, Zustand, NextAuth 4.24, Prisma 5.22. `engines.node` 24.x (this container has Node 22, which needs fixing before running checks).
- DB: `src/lib/db.ts` picks PostgreSQL or SQLite from `DATABASE_PROVIDER`/`DATABASE_URL`. There are two schemas (`prisma/schema.prisma` SQLite and `schema.postgresql.prisma`) plus hand-written SQL in `prisma/production-migrations/` (latest `20260903_google_oauth.sql`). **Production schema changes are made with `prisma db push`** (`provision-production-db.yml`), not versioned migrations.
- Storage: Supabase SDK (`src/server/supabase.ts`) or local disk, selected by `UPLOAD_STORAGE`.
- Integrations in code: Ozow, Google Maps/OAuth, Resend, Twilio WhatsApp, Pusher, web-push, Sentry, Vercel Analytics, GA/GTM/Meta, OpenAI/Anthropic admin AI. About 85 environment variable names are listed in `.env.example`.
- Deploys: native Vercel Git integration on `main`, plus a manual `deploy-production-prebuilt.yml` that needs the `VERCEL_TOKEN` Actions secret.
- Background jobs: Vercel cron `/api/cron/onboarding-reminders` (06:00 UTC, uses `CRON_SECRET`). GitHub Actions call `/api/cron/order-sweep`, `/daily-brief` and `/visitor-report` **without authentication**. This is by design per the code comments (idempotent, returns nothing), but order-sweep swallows every error and always returns `ok: true`, so a green Actions run does not prove the sweep, approvals or reminders worked.
- Checks: `npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build`, `npm audit --omit=dev --audit-level=high`, `git diff --check`. CI (`ci.yml`) runs `db push --accept-data-loss` against its own ephemeral CI database only.

## 4. Access matrix (who can do what today)

| Service                                                                   | Lethela identity                                                           | Production resource owner             | Status                                                                                                   |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| GitHub                                                                    | `letheladeliveries-source`: push, not admin                                | `MilkCyberCreatives` personal account | Code work possible; settings, secrets and transfer need the Milk Cyber owner                             |
| Vercel                                                                    | `letheladeliveries-2100`, team "Lethela", Hobby, empty                     | `milk-cyber-creatives-projects` team  | No visibility into production. Needs an invitation from the Milk Cyber team owner, or a project transfer |
| Neon / Supabase / Ozow / Resend / Twilio / Pusher / Sentry / Google / DNS | not checked; no connectors in this session                                 | unknown                               | Must be checked by the owner in each console                                                             |
| Live site                                                                 | anonymous HTTP only (hosts allowed in the new `lethela` cloud environment) | n/a                                   | Public pages only; admin needs a human sign-in                                                           |

## 5. Migration plan to Lethela-owned administration

Principles: transfer or grant access to **existing** resources rather than creating duplicates; keep shared
Milk Cyber resources untouched; never move production without a verified backup, restore test, rollback
path and named approver. Each phase needs written owner approval before it starts.

**Phase 0: Access without moving anything (low risk, do first)**

1. Milk Cyber owner invites `letheladeliveries-2100` to the `milk-cyber-creatives-projects` Vercel team with the narrowest workable role (Viewer, or Developer, for read/inspect). Then this session can verify the live deployment, env var _names_, integrations (Neon, Blob), domains, cron and usage.
2. Milk Cyber owner records, for each provider console, the account owner, billing owner, and whether Lethela can be added as a member. Provider consoles: Neon, Supabase, Ozow, Resend, Twilio, Pusher, Sentry, Google Cloud, GA/GTM/Search Console, Meta, domain registrar/DNS.
3. Output: a completed dependency map (env var name → provider → account → owner → billing). No secret values.

**Phase 1: Data safety gates (before any move)** 4. Confirm the Neon project, plan, PITR/backup window; take a provider snapshot/branch; restore it into an isolated database; record row counts. Same for storage: list buckets and object counts; copy private objects to an isolated location. Set `DATABASE_RESTORE_TESTED_AT` / `PRIVATE_STORAGE_VERIFIED_AT` only from real evidence.

**Phase 2: Transfer low-coupling resources (one at a time, each with its own acceptance)** 5. GitHub: create a Lethela GitHub **organisation** and transfer the repo into it, **or** add Lethela as admin collaborator. A transfer must be coordinated with the Vercel Git app, Actions secrets (`VERCEL_TOKEN` etc.) and Dependabot. Decide on public vs private (private needs a Vercel plan that supports private-org repos). GitHub redirects the old URL. 6. Resend: create/verify `lethela.co.za` in a **Lethela-owned** Resend account, adding DNS records next to existing records (no NS/MX/apex changes). Rotate the production `RESEND_API_KEY` to that account. Acceptance: one controlled email to an owner-approved address, with a provider event that matches. This also fixes the P0 reminder blocker. 7. Monitoring (Sentry, analytics): invite Lethela or transfer the project; rotate the DSN only if the project changes.

**Phase 3: Vercel project transfer (controlled cutover)** 8. Pre-checks: Lethela team plan chosen and paid (Hobby does not allow commercial use; owner purchase decision); export the env var list (names); record the current production deployment ID and commit for rollback; confirm the Neon/Blob integrations' transfer behaviour (Marketplace integrations may need reconnecting); confirm domain ownership. 9. Use Vercel's native project transfer (Milk Cyber initiates, Lethela accepts) in a low-traffic window. The project ID, deployments, domains and env vars move together. Then verify: production alias resolves to the same deployment; `/`, `/signin`, admin sign-in, `/api/ops/health` (admin), cron, Ozow notify URL reachable. 10. Rollback: transfer back, or re-point the domain to the retained Milk Cyber deployment. Keep the old team's access until acceptance passes.

**Phase 4: Database, storage, payments, domain** 11. Neon/Supabase: transfer the project to a Lethela org (provider-native transfer keeps data and connection strings). If that is impossible, do a migration with a dump/restore drill, a write freeze, cutover, and checks on row counts and checksums. 12. Ozow: confirm the merchant account is in Lethela's legal name and bank account; change only callback URLs/credentials if hosting changes. Then a low-value proof order, with owner approval for the spend. 13. Domain: confirm the registrar account and move it to Lethela's name/billing. No nameserver change unless planned with mail records.

**Phase 5: Decommission (last, separately approved)** 14. After 2–4 weeks stable, remove Milk Cyber's access where appropriate. Never delete original services without explicit approval.

## 6. Proposed Claude Code working plan (small, reviewable PRs)

1. **Docs PR**: add this inventory plus a dated decision log (this file).
2. **Truthful launch status**: the homepage says "Now open" while 0 stores and 0 riders can operate. Propose tying public "open" copy to real readiness (owner decision on wording).
3. **Observable cron**: make order-sweep report per-step failures in its (non-sensitive) response/logs, so green Actions runs mean something. Review whether unauthenticated GET cron endpoints should require `CRON_SECRET`.
4. **Hygiene**: Node 24 in CI/container; triage the Dependabot PRs (prisma 7 and eslint 10 are major and need care; close the July `vercel[bot]` PR if superseded); list stale branches for the owner to prune; remove one-off "Temporary…" workflows.
5. **Schema discipline**: plan a move from `db push` to versioned Prisma migrations (no production run without backup + restore drill).

Operational P0s are outside code: complete store hours/menus/addresses and rider area/agreement; verify the Resend domain; run an owner-approved proof order.

## 7. Decisions / access needed from the owner

- Milk Cyber owner: invite `letheladeliveries-2100` to the Vercel team `milk-cyber-creatives-projects` (Viewer is enough for the next step).
- Milk Cyber owner: grant `letheladeliveries-source` admin on the repo, or approve creating a Lethela GitHub organisation for transfer.
- Owner: say who owns the Resend, Neon, Ozow and DNS accounts today, and whether Lethela should own new ones.
- Owner: budget decision for a commercial Vercel plan for the Lethela team.

## Decision log

- 2026-12-15: Read-only inventory. Created a personal cloud environment `lethela` that allows only `www.lethela.co.za` and `lethela.co.za`, for HTTP checks. No other changes.
- 2026-12-15: Inventory pushed to branch `claude/laughing-cannon-aycaia` (`2c270ce`) with owner approval. No PR.
- 2026-12-15: Added `docs/migration/01-03` (access checklist, database runbook, dependency checklist) and
  `docs/CLAUDE_CODE_HANDOVER.md`. Corrected two over-claims above (bot-only PRs; cache Date header).
  Committed locally, **not pushed**, until the owner reviews. Findings from source: public image URLs in the DB
  embed the storage host, so prefer transferring the storage project over copying it;
  `BANK_DATA_ENCRYPTION_KEY` and `NEXTAUTH_SECRET` must be preserved. Vercel docs: a project transfer
  reports `transferredStoreIds`/`resourceTransferErrors` for connected Marketplace stores.
  Still blocked: Viewer access to the Milk Cyber Vercel team; owners of all other providers unknown.
- 2026-12-15: Runbooks commit `019d942` pushed with owner approval. No PR.
- 2026-12-15: **Migration deferred for budget (owner decision).** No ownership transfers, database moves, paid
  plans, trials, or invitations that need payment until funds are available. Development continues on
  `MilkCyberCreatives/lethela` with the existing production hosting and database; existing access and keys
  are kept. Owner's browser check (reported, not verified from this session): project
  `prj_fQ9srYuFRdvq4rldmokUAL0S7TzN` is accessible to milkcybercreatives; deployment
  `dpl_6tZbUmEC77a6avc5iCsPkwLEpUU5` is Ready; apex and www domains are verified; Marketplace Neon store
  `lethela-postgres` is connected. The effective `DATABASE_URL` wiring is still unverified. Inviting a member
  to the Lethela Hobby team opened a Pro Trial checkout, which was **not** completed. No transfer, invitation,
  trial or database change happened. The runbooks in `docs/migration/` stay ready for later.
- 2026-12-15: Code fix (local, not pushed): the scheduled order sweep and the daily reminder cron no longer
  report success when a step crashes (HTTP 500 naming the step) and report unsent messages (`ok: false`,
  HTTP 200, counts only). This does **not** fix the email failure itself: `lethela.co.za` is still not
  verified in Resend, so reminders keep failing until the domain is verified (DNS and account owner needed).
- 2026-12-15: Owner recorded a **bounded standing authorization** for autonomous development (see
  `docs/CLAUDE_CODE_HANDOVER.md`). Budget stays zero; the push/merge/deploy hold on the cron fix remains.
- 2026-12-15: Cron fix extended (local commits only): approval emails now report refused sends as `failed`
  (they used to count as sent; the batch pacing is unchanged), and automatic approval counts crashed checks.
  The response key is now `failedItems`. Checks: 268 tests, typecheck, lint (one old warning in
  `scripts/order-journey-test.mjs`), format. On the built app with scratch SQLite: healthy `{"ok":true}` 200;
  empty database `failedSteps:["orderSweep","autoApproval"]` 500. Real reminder code with a simulated
  Resend 403 (scratch DB, all outside requests blocked): new code `{"sent":0,"failed":2}`, old code
  `{"sent":0}`. Not run against production; the approval broadcast ended on 26 Oct 2026 by design, so its
  change is checked by tests only.
- 2026-12-15: **New blocker found (not caused by this change):** `next build` now stops with a Next.js
  security error. `npm audit --omit=dev` reports Next.js 16.4.2 affected by 7 moderate advisories (fixed in
  16.5.1) and `ws` with 1 high (fixed in 8.23.0). Any new production build will fail until upgraded; the
  current live deployment is unaffected. Next: a separate upgrade branch with full checks.
- 2026-12-15: Security upgrade prepared on a **separate local branch** `claude/security-upgrade-next-16-5`
  (commit `cafcc32`, based on `main`, independent of the cron fix; not pushed). Next.js and
  eslint-config-next 16.4.2 → 16.5.1 (released 7 Dec; 16.5.2 came out 15 Dec 18:55 UTC and was not chosen
  because it was hours old), ws 8.23.2, fast-uri 4.2.4, glob 13.0.7, terser 5.51.4. Checks: 257 tests,
  typecheck, lint, format, `npm audit --omit=dev --audit-level=high` passes, CI-style build passes (no
  security stop), local smoke test 10/10 with all outside requests blocked. Left: 5 moderate glob/minimatch
  advisories via ESLint (dev) and Sentry's build-time plugin (needs Sentry 11, breaking). Not run: Playwright
  e2e. Merge order suggestion: upgrade first, then the cron fix, each through its own PR and a preview.
- 2026-12-15: Both branches pushed with owner approval (`claude/laughing-cannon-aycaia` at `d22f23b`,
  `claude/security-upgrade-next-16-5` at `cafcc32`). No PRs. GitHub CI runs only on PRs and `main`, so it did
  not run. Vercel preview builds: both **succeeded**. **Correction:** the cron branch (still Next.js 16.4.2)
  built on Vercel, so the local security stop does **not** block every new production build, as written above.
  The advisories are still real (npm audit) and the upgrade is still recommended; it is no longer urgent for
  deploys. Previews were not opened or tested.
- 2026-12-15: Draft PRs opened: #91 (security upgrade; all CI green) and #92 (cron fix; Validate red only at
  the audit step, which also fails on `main`'s lockfile and passes on #91's; CI skipped #92's later Validate
  steps). One explanatory comment posted on #92, then corrected (it first said the skipped steps had passed).
- 2026-12-15: **Owner instruction recorded:** strict standing permission to always push, merge and deploy (see
  `docs/CLAUDE_CODE_HANDOVER.md`). Budget, ownership/database moves, security grants, destructive data actions
  and messages to people still need explicit confirmation.
- 2026-12-15: **Merged and deployed.** #91 (security upgrade) squash-merged as `d07011a`. Vercel production
  deploy succeeded and the live public pages answered 200. #92 (cron fix) was brought up to date with `main`
  (its audit step then passed). With Validate, E2E and Vercel all green, it was squash-merged as `6388d3a`.
  Vercel production deploy: **success**. Live checks after deploy: `/`, `/signin`, `/signup`, `/checkout`,
  `/vendors/register`, `/rider`, `/search` 200; `/api/ops/health` 401 (protected, as expected). Cron routes
  were **not** called by hand, because they send messages and change records. The new response shape
  (`ok`, `failedSteps`, `failedItems`) will first show in the next scheduled GitHub "Order sweep" run. Until
  lethela.co.za is verified in Resend, expect that run to log a warning about failed emails. That warning is
  the intended fix working: failures are no longer hidden.
- 2026-12-16: **Storefront check (read only, no change made).** The homepage already lists only stores
  customers can order from: active and approved, not temporarily closed, with contact, address and opening
  hours, and at least one approved product or published menu item. With none it shows "Stores are adding their
  menus" and lists the joining stores by name only. Production never shows the demo stores. The "Now open in
  Klipfontein View" wording with zero orderable stores is a **recorded owner decision** (Gauta, 13 and 20 Oct
  2026, kept by `tests/open-wording.test.ts` and `tests/launch-readiness.test.ts`). It was not changed. Open
  gap for the owner: listing and checkout do not check that any rider is approved or online, so a customer
  could pay for an order no rider can deliver (the order sweep then alerts admins). No live effect today
  because no store is listed. **Correction:** the `/vendors/kasie-market` 404 is expected. It is a demo seed
  store, and `scripts/live-check.mjs` asserts that it returns 404. It is not a bug.
- 2026-12-16: **Owner decision:** keep store listing and checkout as they are. Stores are not hidden when no
  rider is approved or online. Do not reopen this unless the owner asks.
- 2026-12-16: #94 squash-merged as `e7db770` (admin "Shown to customers" / "Not shown to customers" with
  reasons, plus decision-log entries). Vercel production deploy: success. In a headless browser, `/`, `/signin`,
  `/checkout`, `/search` and `/rider` load (200). Plain `curl` from the cloud session now gets Vercel's Security
  Checkpoint (403, `x-vercel-mitigated: challenge`). That is bot mitigation against this client, not an app
  fault. Use a browser for future live checks. **Cron fix confirmed in production:** the scheduled "Order
  sweep" run on 16 Dec 06:31 UTC returned `{"ok":false,"failedSteps":[],"failedItems":{"profileNudges":8}}`
  and logged a warning. The 8 failed reminder emails, previously reported as success, are now visible. The
  likely cause is the unverified lethela.co.za domain in Resend (owner action). This was inferred, not
  re-checked today.
- 2026-12-16: **Full inspection and end-to-end test.**
  - **Live site (read only, GET requests only, mobile Chromium):** all 43 sitemap pages and 7 more linked
    pages load (200). There were no console errors, failed requests, broken images or links, horizontal
    overflow or images without alt text, and each page has one `h1`.
  - **Local full order journey** (`scripts/run-order-journey-test.sh`: throwaway Postgres, simulated Ozow,
    email and WhatsApp to a local catcher, all other outside hosts blocked): **55/55** passed. It covered
    customer, guest, store, rider and admin. It included Ozow signature, amount and duplicate refusals,
    server-side price checks, rider offers and first-accept, delivery, earnings, ratings, sign-up, password
    reset, automatic approval, and every dashboard tab.
  - **Fixed:**
    - The test silently skipped the admin Products section whenever items were waiting: the badge count
      changed the button's name.
    - Dashboard badge counts read "Products1" to screen readers; on phone tabs the count was hidden from
      them entirely. Both now read "Products 1 to do".
    - A failed journey check now screenshots every open page.
    - Non-breaking `npm audit fix` (semver moderate ReDoS; in-range Sentry, typescript-eslint and minimatch
      updates). The journey test was rerun on the new lockfile.
  - **Left as is:** the 5 remaining moderate advisories need breaking upgrades (Sentry 11, ESLint 10). The
    unauthenticated cron routes are rate-limited and idempotent by design.
- 2026-12-17: **Sentry upgrade.** `@sentry/nextjs` 10.78.1 → 11.27.0. All 5 remaining moderate advisories (glob,
  minimatch) came through Sentry's build-time bundler plugin; `npm audit` now reports **0 vulnerabilities**,
  including dev dependencies. Checks: typecheck, 273 unit tests, lint, format, production build, and the full
  local order journey **55/55**.
- 2026-12-17: **Finding (not changed): Sentry is not active.** There is no `instrumentation.ts` and no
  `withSentryConfig` in `next.config.mjs`, so `sentry.client/server/edge.config.ts` are never loaded and
  `Sentry.init` never runs. The `captureException` calls in `error.tsx`, `global-error.tsx` and three API
  routes (`withSentryRoute`: Ozow create, storage upload, menu import) do nothing, whether or not `SENTRY_DSN` is
  set. The client config also reads `SENTRY_DSN`, which a browser never sees (it would need
  `NEXT_PUBLIC_SENTRY_DSN`). Turning it on would send error details (URLs, and possibly customer data in error
  messages) to the Sentry account behind `SENTRY_DSN`. That needs the owner's decision and a check of which
  account that is. Crashes are still logged to Vercel's logs by `logError`.
- 2026-12-17: **Owner decision:** leave Sentry error reporting off; do not add `instrumentation.ts` or
  `withSentryConfig`. Crashes stay in Vercel's logs via `logError`. Do not reopen this unless the owner asks.
- 2026-12-17: **Go-live readiness assessment. Verdict: not ready to take orders yet.** The software is ready
  (local journey 55/55, live public pages clean, npm audit 0). Operations are not. From the live site check on
  `a8381e4` and the scheduled job logs:
  - Ozow online payment is set up in **live mode**; cash on delivery is off.
  - **Stores: 0 of 6 can take orders.** Missing: opening hours 6, products or menu 5, store name and phone 4,
    store address 4.
  - **Riders: 0 of 3 can deliver; 0 online.** Missing: area 3, rider agreement 3, delivery method 2, name and
    phone 1.
  - **Email is not working:** Resend refuses every send ("The lethela.co.za domain is not verified", last
    17 Dec 10:21 UTC). Affected: store and admin order emails, password reset, profile reminders, morning brief
    and visitor report. Both daily reports returned `{"ok":true,"status":"failed"}` on 17 Dec: nothing reached
    the admins by email or WhatsApp. Fixed in this change so those jobs warn.
  - **WhatsApp status unknown:** the readiness report now says yes or no; the first live check after this
    deploys will show it. Stores and admins hear about paid orders by email, WhatsApp and browser push.
  - Not verified: a real end-to-end Ozow payment in production; whether `EMAIL_VERIFICATION_REQUIRED` is on in
    production (it is off unless set to true).
- 2026-12-17: #98 squash-merged as `38acea1` and deployed (live pages load in a browser). The live site check on
  `38acea1` reports: **"email set up, WhatsApp set up; admin WhatsApp number NOT set
  (ADMIN_NOTIFICATION_WHATSAPP_TO); last WhatsApp error none recorded"**. That explains the silent morning
  reports: WhatsApp was never tried because no admin number is set, and email was refused (Resend domain).
  Admin alerts by WhatsApp (paid order, store or rider slow, no rider accepted) also have no recipient. Store,
  rider and customer WhatsApp messages go to their own numbers and are not affected by this setting. Whether
  Twilio accepts them is not yet known; the first refusal will show in the live check. **Owner action:** set
  `ADMIN_NOTIFICATION_WHATSAPP_TO` (comma-separated admin WhatsApp numbers) in the Vercel production project.
  That project is under Milk Cyber Creatives, which the Lethela account cannot reach.

### 17 Dec 2026: built-in spelling fix for product names

- New products, bulk-imported products and new menu items get their name spelling fixed on save,
  by a built-in word list (`src/lib/product-name-spelling.ts`, `src/lib/product-words.ts`). No
  outside service and no cost, per the owner's instruction that everything be built in.
- Names typed in capitals are put in normal case; till short forms (SWT, NAT, FLAV, SMTH) are
  written out. Words it does not know are left as typed. Real words are never swapped for other
  real words, and plurals are never changed.
- Editing a name keeps exactly what the store types, so a wrong fix can be undone. Saving the
  automatic fix of an approved product's name does not send it back for approval.
- Klipfontein Tavern: account created 17 Dec on the owner's instruction, 56 non-alcohol products
  imported, profile and hours saved, store auto-approved. Liquor waits for the licence.

### 17 Dec 2026: Google listing checklist

- Added `docs/GOOGLE_LISTING_CHECKLIST.md`: Business Profile as a service-area business (no public
  address), Search Console via `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION`, and the ECT Act s43 address
  question for the owner.
- Verified on the live site: no Lethela street address published; robots.txt and sitemap.xml (43 pages)
  fine; Search Console tag not set. All Google steps are owner actions (Lethela's Google account).
- #99 merged and deployed; Klipfontein Tavern's 56 product names corrected in place, still awaiting
  admin approval.

### 17 Dec 2026: built-in photo storage and photo links

- Found: every upload on the live site failed ("Upload failed") and no uploaded photo existed anywhere,
  so storage (Supabase) was never working. Cause not visible without the Vercel/Supabase accounts.
- Owner decision: build storage into Lethela's own database, no paid services.
- Uploads now go to the `app_stored_files` table by default in production (`UPLOAD_STORAGE` unset or
  `database`). Photos are shrunk to WebP (max 1200 px, documents 2200 px) with metadata, including
  phone location, removed. Public photos are served at `/media/...` with year-long caching; private
  documents only through `/api/files` with the existing access checks.
- The app creates the table itself on first use (additive, `CREATE TABLE IF NOT EXISTS`); the same
  SQL is in `prisma/production-migrations/20261217_stored_files.sql`. The table is in both Prisma
  schemas so a future `db push` keeps it. Checked on a local Postgres: the created table matches the schema.
- Photo links: products and menu items may use a photo link from Open Food Facts instead of an
  upload (no storage used). Other websites are refused. Linked photos show a credit on the product
  page; the terms page has a Photo credits section.
- After deploy, uploads still failed. The readiness report (#102) showed production had
  `UPLOAD_STORAGE=supabase` set and Supabase did not answer ("fetch failed"). Owner decision: fix in
  code. Production now always uses the database and ignores `UPLOAD_STORAGE=supabase` (and `local`
  on Vercel); Supabase is used only outside production when named. The env check scripts no longer
  require Supabase keys. Files stored earlier on Supabase stay unreachable (they already were).
- Open Food Facts photo links did not load in the owner's browser. Owner decision: copy pasted
  links automatically. A pasted Open Food Facts link is now copied into Lethela's storage when a
  product or menu item is saved (stored once per link under `library-photos/`). If the library's
  image server refuses, the original photo is taken from its public file store and the library's
  rotation and crop are applied. If neither works, the save is refused with "Please upload the
  photo instead". The 13 Klipfontein photos were re-uploaded as Lethela's own copies.

### 22 Dec 2026: full platform inspection

- Owner ask: "Please do full inspection". Live site, both domains, code, order journey, public pages
  and dashboards were checked against main `5e24052`.
- Money and privacy: a paid order can no longer be sent to Ozow a second time; changing the address or
  other details at checkout starts a fresh order key (before, the old details were kept or the
  checkout stayed refused); the customer tracking API no longer returns store prices, markup or
  payout fields; rider location updates are refused once a delivery is not active.
- Ordering stays online-only: the WhatsApp order button left in the cart was removed.
- Live updates for store order changes and rider offers now use the order's real channel. First-time
  Google sign-in code fixed (Google sign-in is still not configured in production).
- Look: text that became unreadable on the white redesign fixed on checkout, cart, about, categories,
  pricing, product, rider and error pages; the cart is no longer covered by the phone bottom bar.
- Dependencies: papaparse updated for a high security advisory; `npm audit` reports 0.
- Provider effects: none. No production data changed, no messages, orders or payments made.
- Blockers, owner actions: verify lethela.co.za in Resend (every email is refused until then); set
  `ADMIN_NOTIFICATION_WHATSAPP_TO`; stores able to take orders 1 of 7; riders able to deliver 0 of 3;
  one real Ozow payment and refund; then decide when to reopen ordering (paused by the owner, 17 Dec).

### 22 Dec 2026 (evening): product photos broken on the live site

- Found in the owner's browser: every product photo and store logo answered "402 Payment required".
  Vercel's free monthly image-resizing allowance was used up; the stored photos themselves were fine.
- Fix, at no cost: `next/image` now uses `src/lib/image-loader.ts`. Stored photos are resized by
  Lethela on `/media/...?w=` (fixed widths, cached for a year by the CDN); photos shipped with the
  site are served as they are. The two heaviest category photos were made smaller.
- The live site check now also loads the homepage photos, and fails when one is refused.
- Provider effects: none. No production data changed.

### 22 Dec 2026 (evening): owner dashboard checked in the owner's browser (read only)

- The readiness page called 10 stores and 2 riders "Ready" while 1 store could take orders and no
  rider had finished their profile. It now counts finished ones, says what is missing, and shows
  email, owner alerts, Google sign-in and whether ordering is open.
- Approved stores and riders that miss basics now show what is missing with the reminder buttons.
- An order unpaid for more than a day no longer counts as live or asks for attention.
- Dates in admin, feedback and order tracking are South African ("22 Dec 2026, 20:38").
- Google sign-in: the button is hidden because `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are not
  set in production (owner action). The owner confirmed that ordering stays closed on purpose.
- Provider effects: none. No production data changed.

### 23 Dec 2026: signed-in pages checked again, small fixes

- Owner ask: "Do whatever it takes to make things perfect ... Investigate everything". Full order test
  56 of 56 on a throwaway copy; signed-in pages looked at in the owner's Lethela browser (read only).
- Fixed: notification switches drawn as blobs on the account page; unpaid old orders say "Not paid";
  the visitor report names products and stores and counts a product page as shopping; an account
  without a rider application no longer reads "Approved by Lethela"; the store dashboard says when
  Lethela checkout is closed; terms and account text no longer mention WhatsApp orders.
- The dashboard end-to-end check failed on main for #145 because it left the sign-in page before the
  page had moved on by itself; it now waits for that.
- Email: lethela.co.za is verified in the Lethela Resend account, but production still gets "not
  verified", so its `RESEND_API_KEY` appears to belong to another account (owner action).
- Provider effects: none. No production data changed, no messages, orders or payments made. Ordering
  stays closed by the owner.

### 26 Dec 2026: inspection for improvements

- Owner ask: "Please do full inspection to improve". No faults on the live site since 23 Dec; the live
  check, security audit and speed scores were clean. These changes help people find and buy.
- Stores with 12 or more products have a "Search this store" box (`src/components/StoreProducts.tsx`).
- Checkout asks for a stand number, street or landmark in plain view and needs at least one, so a
  rider is never sent to a suburb only. While ordering is paused the notice is at the top.
- Category pages read a store's whole range before sorting it; reading the newest 120 products could
  leave a category looking empty. Categories with something to buy come first on the homepage and the
  categories page, an empty one points to what is available, and the sitemap leaves empty ones out
  until a store lists something there (`src/lib/stocked-categories.ts`).
- Shorter footer and a tidier search form on phones; plainer wording on checkout, tracking and sign-up.
- Provider effects: none. No production data changed. Ordering stays closed by the owner.

### 26 Dec 2026 (afternoon): getting ready to open ordering

- Owner decision: open ordering once it is ready, which means a rider is ready, emails and order alerts
  work, and the owner has done one real test order and refund. Until then `ORDERING_PAUSED_BY_OWNER`
  stays `true`. The live site check now prints what is still missing.
- Email cause proven: the live `RESEND_API_KEY` belongs to the Milk Cyber Creatives Resend account
  (its log shows the refused sends), which does not hold lethela.co.za. The domain is verified in the
  Lethela Resend account, so the owner has to put that account's key in Vercel.
- Vercel: `ADMIN_NOTIFICATION_WHATSAPP_TO` set to Lethela's public WhatsApp number and
  `GOOGLE_CLIENT_ID` added. Google Cloud project `lethela`: live address and callback added to the
  "Lethela Web" client, and sign-in opened to all Google users. Still needed: `GOOGLE_CLIENT_SECRET`.
- An old refused email no longer counts as a current fault once a later one has gone out.
- Vercel requires an authenticator app on the owner's account by 20 January 2027.

### 26 Dec 2026: Klipfontein Tavern leaves Lethela

- Owner instruction: the store gets no email at all; its owner no longer wants to work with Lethela.
- `src/lib/departed-stores.ts` lists stores that left. Every email and WhatsApp passes one check in
  `src/lib/notification-channels.ts` that drops the store's, its owner's and its team's contacts, read
  from the database. If that check cannot run, the message is held back.
- The store is suspended once, without a message, by `src/lib/departed-store-retirement.ts`. Nothing is
  deleted. To bring it back: remove it from the list, then approve it in Admin > Vendors.

### 26 Dec 2026: Buy for me (paid first)

- Owner request: people send Lethela to buy from any shop and deliver, payment first. It opens and closes
  with the rest of ordering (`src/lib/ordering.ts`), so it is closed until the owner's conditions are met.
- Lethela buys as the customer's agent. Paying first is not what makes this lawful by itself: the consent
  tick, the separate fee, the budget limit, the kept slip and the returned change do. Rules and limits
  are in `src/lib/errands.ts`; server steps are in `src/lib/errand-orders.ts`.
- A request is an ordinary order with an `errand` part in `itemsJson`, on a hidden internal store
  (`lethela-buy-for-me`), so payment, riders, tracking and refunds are shared. No schema change.
- Flow: Ozow paid, riders asked, rider accepts, admin sends the shopping money and records it in
  Admin > Operations, rider adds the slip and total, customer sees both, admin refunds the change.
  Riders never use their own money. Sending money and refunds stay manual.
- Defaults chosen: R50 to R600, 08:00 to 18:00 (`BUY_FOR_ME_HOURS`), same markup as stores shown as a
  service fee, no alcohol, tobacco, medicine, fuel, airtime, vouchers, bets or weapons.
- A lawyer and Lethela's bank should confirm the payment rules before it opens to the public.

### 26 Dec 2026: the live database reached its free limit

- Neon paused `lethela-postgres` (production) after 100 compute hours in December. Everything that
  reads the database failed; nothing was lost. The free allowance resets on 1 January; the paid Launch
  plan resumes it at once and covers every database in that Neon account. The owner is deciding.
- To use less: open dashboards ask every 15 minutes while ordering is closed (`src/lib/live-refresh.ts`;
  normal speed returns by itself when ordering opens). The homepage is rebuilt at most
  every 15 minutes, store pages every 5 (they show "Open now"), product and category pages every hour. Checkout still reads live prices and stock.

### 29 Dec 2026: noticing a stopped database

- The live site check passed for days while the database was paused, because the pages still open. It now
  fails when readiness answers 503 (on a pull request it only reports it, since a PR can't fix that).
- Neon: the largest size of Lethela's database went from 1 to 0.25 CU, so 100 free compute hours last
  up to 400 hours awake a month. It can be raised under Computes in the Neon project.

### 29 Dec 2026: order alerts without WhatsApp

- The owner asked whether Twilio is needed. Stores (new order, reminder) and riders (delivery request,
  collection reminder) were only told by WhatsApp, push and the dashboard. They now also get an email,
  and stores get a bell notification for a new order, so WhatsApp is an optional extra.
- A store without its own email address is emailed at its first team member's.

### 30 Dec 2026: Lethela Corner, Lethela's own shop

- Owner decision: Lethela sells through its own shop, Lethela Corner, instead of Klipfontein Tavern. The
  tavern stays hidden and uncontacted (`src/lib/departed-stores.ts`) and nothing of it is reused.
- Owner, same day: "We are remote, we use a system of getting things for you so we do not have a
  physical shop yet". So the shop is the Buy for me service (`/buy-for-me`), with no address, product
  list or store record. PR #157's setup form, which asked for those, is removed.
- The delivery fee and the riders asked come from the shop the customer names, as before.
- `/vendors/lethela-corner` leads to `/buy-for-me`. The homepage, footer and search show Lethela Corner
  only while ordering is open. Name: `src/lib/own-shop.ts`.
- Owning a store no longer changes an OWNER or staff account to VENDOR (`storeOwnerRole`).
- Owner, later that day: "Put products up please and have a buy for me option". The page now shows a
  shelf of everyday goods (`src/lib/own-shop-shelf.ts`) that customers tap onto their Buy for me list.
  They carry no prices, because the owner has not set any: the till slip decides, inside the limit.

### 30 Dec 2026: full inspection, orders and refunds

- The tracking page asked for more refreshes than the server allowed, so it failed after about 12 minutes,
  and one failed refresh cleared the page. The limit is higher and a failed refresh keeps the order shown.
- Refunds could be opened but never closed, and a cancelled paid order opened none. Cancelling now opens a
  full refund, and Admin > Operations > Refund cases records the reference once the money is paid back. A
  part refund leaves the order's status alone. Lethela still pays the money back in Ozow or at the bank.
- Status changes only count if the order hasn't changed meanwhile (`src/lib/order-move.ts`), so two people
  can't overwrite each other. A store can't change an order once a rider has collected it.
- A rider who gave an order back can be given it again. Store and rider are told when an order is cancelled.
- Customers get email for paid, on the way and delivered; guests without an email address get none.
- The checkout success page waits up to 5 minutes for Ozow's confirmation instead of about 10 seconds.
- The homepage "Cold drinks, 18+" card shows only while a store has drinks to sell.
