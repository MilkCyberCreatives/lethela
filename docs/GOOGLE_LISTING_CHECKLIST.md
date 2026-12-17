# Google listing checklist (no public address)

Owner tasks to put Lethela on Google. They need Lethela's own Google account; Claude cannot sign in to
Google. Google decides on approval; following these steps avoids the usual reasons for rejection.

Checked 17 Dec 2026 on the live site: no Lethela street address is published (structured data names only
the service area, Klipfontein View, Midrand); `robots.txt` allows public pages and blocks admin,
checkout and account pages; `sitemap.xml` returns 43 pages; the Google Search Console tag is **not** set yet.

## 1. Google Business Profile (Maps and Search listing)

- [ ] Sign in at business.google.com with Lethela's Google account.
- [ ] Business name: exactly **Lethela**. No extra keywords (the most common cause of suspension).
- [ ] Category: **Delivery service** (or Food delivery service).
- [ ] "Do you want to add a location customers can visit?" → **No**. This makes Lethela a
      service-area business, so no address is shown to the public.
- [ ] Service area: Klipfontein View, Midrand. Add areas only when stores and riders are live there.
- [ ] Phone: 072 390 8919 (the number on the website). Website: https://www.lethela.co.za
- [ ] Verification: Google asks for an address privately, to confirm the business. It is not shown.
      For a video check, record in one take: the service area, something with the Lethela name
      (branding, delivery bag, signage), and proof of running it (for example the Lethela admin open on
      your phone). Review usually takes a few days.
- [ ] After approval: add the logo, a cover photo, opening hours and a short description. Keep the name
      unchanged.

## 2. Google Search Console (the website in Google search)

- [ ] search.google.com/search-console → Add property → **URL prefix** → `https://www.lethela.co.za`.
- [ ] Choose **HTML tag**. Copy only the code inside `content="..."`.
- [ ] Vercel (Milk Cyber Creatives account) → Lethela → Settings → Environment Variables:
      add `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION` = that code (Production), then redeploy.
      The site already reads this setting (`src/app/layout.tsx`); no code change needed.
- [ ] Ask Claude to confirm the tag is live, then click **Verify**.
- [ ] Sitemaps → submit `sitemap.xml`.
- [ ] After a few days: check Pages (indexed) and fix anything listed under "Why pages aren't indexed".

## 3. Legal address (decision for the owner)

The ECT Act, section 43, asks online sellers to show a physical address for receiving legal documents.
The site shows none today. To comply without a home address, use the company's registered office address
(already public at CIPC) or an accountant's or lawyer's address, with their permission. Confirm with an
accountant or lawyer. Once chosen, it is added to the terms page only, not to the Google listing.
