# 03 — Transfer dependency checklist

Status: **prepared 15 Dec 2026 from source at `9c7ff51`; production values not inspected.** Use it before
transferring the Vercel project, GitHub repo, database or storage. Every item needs a ✅ with date and evidence,
or an owner-approved "accepted risk".

## A. Values that must be carried over unchanged (changing them loses data or breaks links)

| Env var (name only)                                                                                   | Why it must not change                                                                                                                                                       |
| ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL` (+ `DATABASE_PROVIDER`)                                                                | The live data. Changes only in a planned cutover (runbook 02).                                                                                                               |
| `BANK_DATA_ENCRYPTION_KEY`                                                                            | Decrypts bank account numbers in `Vendor` and `RiderApplication`. Losing it means that data is lost.                                                                         |
| `NEXTAUTH_SECRET`                                                                                     | Signs sign-in sessions, **order tracking links**, vendor sessions, password-reset and email-verification links. Changing it logs everyone out and breaks links already sent. |
| `VENDOR_SESSION_SECRET`, `RIDER_CONSOLE_SECRET`, `PASSWORD_RESET_SECRET`, `EMAIL_VERIFICATION_SECRET` | Same effect for their own sessions and links.                                                                                                                                |
| `WEB_PUSH_VAPID_PRIVATE_KEY`, `WEB_PUSH_VAPID_PUBLIC_KEY`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`             | Existing push subscriptions are tied to this key pair.                                                                                                                       |
| `SUPABASE_URL` / `STORAGE_BUCKET_URL` + buckets                                                       | Public image URLs saved in the database contain the storage host.                                                                                                            |
| `OZOW_SITE_CODE`, `OZOW_PRIVATE_KEY`                                                                  | Payment hash validation for in-flight orders and callbacks.                                                                                                                  |
| `ADMIN_APPROVAL_KEY`, `CRON_SECRET`                                                                   | Can be rotated later, but not in the same step as a transfer.                                                                                                                |

A Vercel **project transfer** keeps the project's env vars. Still, before transferring, the source owner must
confirm that each row above exists, and store a backup copy of the irreplaceable ones
(`BANK_DATA_ENCRYPTION_KEY`, `NEXTAUTH_SECRET`) in the owner's password manager. Vercel marks sensitive
values as unreadable after saving, so check whether a readable copy exists anywhere **before** relying on it.

## B. Values that can be rotated to Lethela-owned accounts (one at a time, after the transfer)

`RESEND_API_KEY` (+ from addresses), `TWILIO_*`, `PUSHER_*` / `NEXT_PUBLIC_PUSHER_*`, `SENTRY_DSN`,
`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GOOGLE_MAPS_API_KEY` / `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`,
`NEXT_PUBLIC_GTM_ID` / `NEXT_PUBLIC_GA4_ID` / `NEXT_PUBLIC_META_PIXEL_ID` / `META_CONVERSIONS_API_TOKEN`.
`GOOGLE_CLIENT_ID`/`SECRET`: keep the existing OAuth client and move the Google Cloud project, otherwise
Google sign-in shows a new consent screen and needs new redirect URIs.

`NEXT_PUBLIC_*` values are baked in at build time, so rotating one needs a redeploy of the same commit.

## C. URLs and external registrations tied to the domain

These survive a project transfer **as long as `www.lethela.co.za` stays attached and serves the same app**:

- Ozow notify / success / cancel URLs: built at runtime from the site URL (`/api/payments/ozow/notify`).
  Check whether the Ozow merchant portal also stores a fixed notify URL.
- NextAuth Google callback `https://www.lethela.co.za/api/auth/callback/google`: registered in the Google
  OAuth client.
- `NEXTAUTH_URL`, `NEXT_PUBLIC_SITE_URL`: must stay `https://www.lethela.co.za`.
- GitHub workflows call `https://www.lethela.co.za/api/cron/{order-sweep,daily-brief,visitor-report}` and
  `live-check` by domain, so they keep working.
- Resend domain records (DKIM/SPF) and Search Console, Bing and Meta domain verification TXT records live in DNS.

## D. Vercel project transfer prerequisites (S-VC → Lethela team)

- [ ] L-VC has Viewer access to S-VC and has inventoried: production deployment ID and commit, env var
      **names** per environment, connected stores/integrations, domains, cron jobs, function regions, usage.
- [ ] Where the domains live: if `lethela.co.za` is a **team-level domain** in S-VC (bought or added there),
      the domain also needs a move (`vercel domains move`). That keeps its DNS records but does not move projects.
      If it is only attached to the project with external DNS, it moves with the project. Verify which.
- [ ] Marketplace stores (database, Blob) connected to the project: confirm they appear in
      `transferredStoreIds` behaviour and that the integration is installable in the Lethela team.
      `partnerCalls` and `resourceTransferErrors` must be empty after the transfer.
- [ ] Lethela team plan: Vercel's Hobby plan is for **non-commercial** use. A trading marketplace needs a
      commercial plan (an owner purchase decision; no purchase made). The transfer may drop paid features
      (concurrent builds, password protection) if the target plan lacks them.
- [ ] GitHub connection: the Vercel GitHub App must be installed on the account that owns the repo **and** be
      reachable from the Lethela team, or auto-deploys stop after the transfer. If the repo also moves to a
      Lethela org, do that as a **separate step** with its own verification.
- [ ] `VERCEL_TOKEN` GitHub Actions secret (used by the manual prebuilt-deploy and DB-provision workflows)
      belongs to S-VC: replace it with a Lethela-team token after the transfer, or leave those manual
      workflows unused.
- [ ] Vercel cron `/api/cron/onboarding-reminders` (daily 06:00 UTC) is within Hobby limits, but check
      `maxDuration = 60` functions and current usage against the target plan.
- [ ] Rollback recorded: the production deployment ID before the transfer; who can transfer it back; DNS
      unchanged.
- [ ] Window: low traffic, no orders in progress (check admin orders), the owner reachable.

Acceptance after the transfer (no code change in the same step): `/` 200 from the same deployment;
`/signin`, `/vendors/signin`, `/rider` 200; admin sign-in works; `/api/ops/health` (admin) shows postgresql,
persistent and storage ok; next scheduled live check passes; no new runtime errors for 30 minutes;
deployment commit unchanged.

## E. GitHub repo transfer prerequisites (if chosen)

- [ ] Every active developer asked about local or unpushed work and forks. Open PRs being bot-only does not
      prove there is none.
- [ ] Actions secret names recorded (S-GH can list them; values do not move with a transfer to another
      account; they must be re-added by an admin of the new org).
- [ ] Vercel GitHub App granted on the new org; Dependabot settings; branch protection; webhooks; deploy keys.
- [ ] Public vs private decided (the repo is public today; code secrets must stay out of it either way).
- [ ] After the transfer: push a docs-only commit to a branch and confirm Vercel builds a preview from the new
      location, **before** relying on production auto-deploys.

## F. Known open items that are not migration steps but affect them

- Email is failing today (Resend domain unverified), so the owner cannot rely on email notices during the
  migration.
- 0 of 6 stores and 0 of 3 riders are operable (15 Dec live check), so customer impact from a short pause is
  low, but this does not replace the rollback plan.
- The homepage cache showed a 13 Dec `Date` header on 15 Dec. This is **not proof** that revalidation is
  failing (a cached page keeps its original date until it is regenerated). Check Vercel runtime logs once
  Viewer access exists.
