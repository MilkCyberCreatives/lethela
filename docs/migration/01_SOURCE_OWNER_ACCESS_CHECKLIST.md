# 01 — Source-owner access checklist (per provider)

Status: **prepared 15 Dec 2026, nothing requested or granted yet.** Each row needs the person who owns the
existing account (the "source owner") to act. Claude must not grant access, accept invitations, make
purchases, or transfer resources without written owner approval for that specific step.

Rules for every provider:

- Prefer **inviting a Lethela identity into the existing account** (read-only first), then a provider-native
  **ownership transfer** that keeps the same resource, endpoint and data. Copy or duplicate only if transfer
  is impossible.
- Never paste passwords, API keys, connection strings, recovery codes or one-time codes into chat, docs or
  Git. Record names, IDs, roles and dates only.
- A browser sign-in is not ownership. Record the **billing owner** and **organisation owner** separately.

## Identities

| Label  | Identity                                                                                    | Verified?                                            |
| ------ | ------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| L-GH   | GitHub user `letheladeliveries-source`                                                      | Yes, 15 Dec: push+triage on the repo, not admin      |
| L-VC   | Vercel user `letheladeliveries-2100`, team "Lethela" `team_QxcYiD9xvgnFbFt4koLUemmH`, Hobby | Yes, 15 Dec via Vercel MCP; team has 0 projects      |
| L-MAIL | Lethela Google account (the owner's Lethela mailbox)                                        | Shown in the owner's browser; not verified from here |
| S-GH   | GitHub user `MilkCyberCreatives` (personal account; owns the repo)                          | Yes                                                  |
| S-VC   | Vercel team `milk-cyber-creatives-projects` (`team_BLcgVmtxwgxliRt0sECEsRdI`)               | Yes, 403 to L-VC                                     |
| S-?    | Owner of each provider account below                                                        | **Unknown** for every provider except GitHub/Vercel  |

## Checklist

Fill in the blank cells. "Ask" is the smallest first step; "Later" is the ownership step after backups pass.

### 1. GitHub — repo `MilkCyberCreatives/lethela`

- Source owner: S-GH (personal account). Role needed: account owner.
- Ask: make L-GH **Admin** collaborator (Settings → Collaborators), so Lethela can read Actions secret
  _names_, branch protection, Dependabot, webhooks and deploy keys.
- Later options (owner decides): (a) create a Lethela GitHub **organisation** owned by L-GH, then S-GH
  transfers the repo into it; or (b) keep it under S-GH with Lethela as admin.
- Before transfer, record: the Vercel GitHub App installation on S-GH and its repo access; Actions secret
  names (`VERCEL_TOKEN` is referenced); open-branch owners; public vs private (a private org repo may need a
  paid Vercel plan to deploy).
- Unknown: whether other people or agents push from their own forks or local checkouts. Open PRs are all
  bots, but that does **not** prove no other developer has unpushed or local work. Ask S-GH and known
  developers directly.

### 2. Vercel — project `lethela` (`prj_fQ9srYuFRdvq4rldmokUAL0S7TzN`) in S-VC

- Source owner: an **Owner** of team S-VC (name: _unknown_). Role needed for the transfer: Owner.
- Ask: invite L-VC to S-VC as **Viewer** (or Developer if Viewer cannot see env var names/integrations).
  Then Claude can verify read-only: the live production deployment and commit, env var _names_ per
  environment, connected stores/integrations, domains, cron, usage/limits.
- Later: a native project transfer from S-VC to the Lethela team (the source Owner starts it, an Owner of
  the Lethela team accepts it). See 03 for prerequisites.
- Unknown: team plan and usage today; whether the database and Blob stores are **Vercel Marketplace
  resources** owned by S-VC (these can move with the project) or external accounts.

### 3. Database — provider **not yet verified**

- Evidence: a resource named `lethela-postgres` was seen in S-VC storage on 3 Dec (historical). Code supports
  PostgreSQL or SQLite. Do not assume Neon until runbook 02 step D1–D3 is done.
- Source owner: whoever owns the database's provider account, or S-VC if it is a Vercel Marketplace resource.
- Ask: read-only console access for a Lethela identity (or a screen-share with the source owner) to record
  provider, organisation, project ID, region, plan, branch/database names, backup/PITR window.
- Later: provider-native transfer (for example Neon project transfer between organisations, or the
  Marketplace resource moving with the Vercel project), which keeps the same host and connection string.
- Unknown: provider, account owner, plan, backup retention, whether a restore was ever tested.

### 4. File storage (Supabase Storage, or local)

- Code: `UPLOAD_STORAGE`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE`, `SUPABASE_BUCKET`,
  `SUPABASE_PRIVATE_BUCKET`, `STORAGE_BUCKET_URL`.
- Critical: public images are stored in the database as **full Supabase public URLs** (the project host is
  in each URL). Copying files to a _new_ Supabase project would break every stored image link unless the
  database rows are rewritten. **Prefer transferring the existing Supabase project to a Lethela
  organisation**, which keeps the project ref and URLs.
- Source owner: owner of the Supabase organisation that holds the project (_unknown_).
- Ask: add a Lethela identity to that organisation as a read-only/Developer member; record project ref, bucket
  names, public/private setting and object counts.
- Unknown: whether production uses Supabase at all (check `/api/ops/health` → `storage.provider`).

### 5. Email — Resend

- Code: `RESEND_API_KEY`, `ADMIN_NOTIFICATION_EMAIL_FROM`, `PASSWORD_RESET_EMAIL_FROM`.
- Current fact (15 Dec live check): sending fails because `lethela.co.za` is not verified in the account
  that the production key belongs to.
- Source owner: owner of the Resend account behind the production key (_unknown_; the earlier connected
  account hit a domain-plan limit).
- Ask: identify that account (the key's owner can see it in Resend → API Keys; no key value needed).
  Decide: verify the domain in that account, or create a **Lethela-owned** Resend account (L-MAIL) and
  rotate the key there. The second option is a new resource, but there is no data to lose.
- Needs DNS access (item 10) to add DKIM/SPF records next to existing ones. No MX/NS change.

### 6. Payments — Ozow

- Code: `OZOW_SITE_CODE`, `OZOW_PRIVATE_KEY`, `OZOW_IS_TEST`, `NEXT_PUBLIC_OZOW_IS_TEST`. The notify URL is
  built from the site URL: `/api/payments/ozow/notify`.
- Source owner: Ozow merchant account holder (_unknown_; must be the legal business receiving money).
- Ask: confirm the merchant's legal entity, settlement bank account holder, live vs test, and who has portal
  users. Add a Lethela portal user if Ozow allows.
- Later: if the merchant is not in Lethela's name, that is a contractual change with Ozow (KYC); Claude cannot
  do it. Keep the same site code during any hosting move.

### 7. WhatsApp / SMS — Twilio

- Code: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_FROM`, `ADMIN_NOTIFICATION_WHATSAPP_TO`.
- Source owner: _unknown_. Ask: the account owner, WhatsApp sender number owner (Meta Business), templates and
  balance. Twilio supports subaccount/project transfer only in limited cases; the WhatsApp sender is tied to a
  Meta Business account, which must also be Lethela's.

### 8. Realtime — Pusher

- Code: `PUSHER_APP_ID`, `PUSHER_KEY`, `PUSHER_SECRET`, `PUSHER_CLUSTER`, `NEXT_PUBLIC_PUSHER_*`.
- Source owner: _unknown_. Ask: add a Lethela collaborator to the app. Stateless; a new Lethela app plus key
  rotation is acceptable with a short controlled switch.

### 9. Monitoring and analytics — Sentry, GA4/GTM, Search Console, Bing, Meta

- Code: `SENTRY_DSN`, `SENTRY_ENVIRONMENT`, `NEXT_PUBLIC_GTM_ID`, `NEXT_PUBLIC_GA4_ID`,
  `NEXT_PUBLIC_META_PIXEL_ID`, `META_CONVERSIONS_API_TOKEN`, `NEXT_PUBLIC_*_VERIFICATION`.
- Ask: add L-MAIL as Admin/Owner on each existing property (GA4, GTM, Search Console all support adding owners
  without moving history). Sentry: add a member, or transfer the project to a Lethela organisation.

### 10. Domain and DNS — `lethela.co.za`

- Previous nameservers `main.nameserver1-4.co.za` (historical; the registrar is not proven).
- Source owner: registrant and registrar account holder (_unknown_).
- Ask: registrar name, registrant name on the .co.za record, account holder, renewal date, auto-renew, who
  can edit DNS. Export a full DNS zone listing (A/CNAME/MX/TXT) **before** any change.
- Later: change the registrant/account to Lethela through the registrar's process. No nameserver changes as
  part of this.

### 11. Google Cloud — Maps and OAuth

- Code: `GOOGLE_MAPS_API_KEY`, `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.
- Ask: project ID, billing account owner, OAuth consent screen owner, authorised redirect URIs. Add L-MAIL as
  Owner on the existing project; move the billing account later. Do not create a duplicate project: a new
  OAuth client changes the sign-in screen and needs new redirect URIs.

### 12. AI providers — OpenAI / Anthropic (optional admin AI)

- Code: `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `ADMIN_AI_*`. Low risk: a Lethela-owned key plus rotation is
  fine. Note: the Claude subscription and the Anthropic API billing are separate.

## Record template (copy per provider)

```
Provider:
Resource (name/ID):
Account/org owner:
Billing owner:
Lethela identity:
Role granted:        (none / viewer / developer / admin / owner)
Read or write:
Verified on / by:
Transfer method:     (native transfer keeps endpoint? yes/no)
Blocker:
Next owner action:
```
