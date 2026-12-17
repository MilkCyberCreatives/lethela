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

## 3. Google Analytics 4 (optional, free)

- [ ] analytics.google.com → create a property "Lethela", web stream `https://www.lethela.co.za`.
- [ ] Copy the Measurement ID (starts with `G-`).
- [ ] Vercel → Environment Variables: `NEXT_PUBLIC_GA4_ID` = that ID (Production), then redeploy.
      The site loads it only after a visitor accepts analytics cookies (`src/components/MarketingScripts.tsx`).

## 4. Google Merchant Center (later, free listings)

- [ ] Only after stores have approved products with real photos.
- [ ] merchants.google.com → add the website (verified through Search Console) → Products → add a
      scheduled feed: `https://www.lethela.co.za/feeds/google-merchant.xml`.
- [ ] Before connecting: decide whether liquor goes in the feed. Google restricts alcohol products;
      the feed currently includes approved liquor items. Claude can exclude them on request.

## Not needed (would cost money or is optional)

- Google Maps API key: needs a billing card. The site uses free OpenStreetMap for addresses and distance.
- Google Ads: paid.
- Google sign-in for customers: optional; email and password sign-in already works.

## 5. Legal address (decision for the owner)

The ECT Act, section 43, asks online sellers to show a physical address for receiving legal documents.
The site shows none today. To comply without a home address, use the company's registered office address
(already public at CIPC) or an accountant's or lawyer's address, with their permission. Confirm with an
accountant or lawyer. Once chosen, it is added to the terms page only, not to the Google listing.
