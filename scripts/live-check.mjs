// Checks that the live Lethela site answers on both domains, serves the expected commit
// and shows its public pages. It only sends GET requests to public, signed-out pages, so it
// never places orders, sends messages or changes data.
//
// Usage: node scripts/live-check.mjs [expectedCommitSha]
import { appendFileSync } from "node:fs";

const expectedCommit = (process.argv[2] || "").trim();
const primary = "https://www.lethela.co.za";
const apex = "https://lethela.co.za";
const waitForCommitMs = Number(process.env.LIVE_CHECK_WAIT_MS || 0);

const pages = [
  // While the owner has ordering paused the banner says "Delivering in Klipfontein View".
  { path: "/", contains: ["Now open|Delivering in Klipfontein View"] },
  { path: "/areas/klipfontein-view" },
  { path: "/how-it-works" },
  { path: "/faq" },
  { path: "/about" },
  { path: "/contact" },
  { path: "/search" },
  { path: "/categories" },
  { path: "/track" },
  { path: "/signin" },
  { path: "/signup" },
  { path: "/forgot-password" },
  { path: "/vendors/register" },
  { path: "/vendors/signin" },
  { path: "/rider" },
  { path: "/robots.txt" },
  { path: "/sitemap.xml", contains: ["<urlset"] },
  { path: "/manifest.webmanifest" },
  // A built-in demo store must never open on the live site: it does not exist.
  { path: "/vendors/kasie-market", status: 404 },
];

const lines = [];
let failed = false;

function log(ok, text) {
  if (!ok) failed = true;
  const line = `${ok ? "OK  " : "FAIL"} ${text}`;
  lines.push(line);
  console.log(line);
}

async function get(url, init = {}) {
  const started = Date.now();
  try {
    const response = await fetch(url, {
      redirect: init.redirect || "follow",
      headers: { "user-agent": "LethelaLiveCheck/1.0", "cache-control": "no-cache" },
      signal: AbortSignal.timeout(30_000),
    });
    const body = init.redirect === "manual" ? "" : await response.text();
    return { response, body, ms: Date.now() - started };
  } catch (error) {
    return { error, ms: Date.now() - started };
  }
}

async function liveCommit() {
  const { response, body } = await get(`${primary}/api/ops/version?check=${Date.now()}`);
  if (!response?.ok) return null;
  try {
    return JSON.parse(body).commit || null;
  } catch {
    return null;
  }
}

// 1. Which commit is live
let commit = await liveCommit();
if (expectedCommit && waitForCommitMs > 0) {
  const deadline = Date.now() + waitForCommitMs;
  while (commit !== expectedCommit && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 15_000));
    commit = await liveCommit();
  }
}
if (expectedCommit) {
  log(
    commit === expectedCommit,
    `live commit ${commit ? commit.slice(0, 7) : "unknown"} (expected ${expectedCommit.slice(0, 7)})`,
  );
} else {
  lines.push(
    `INFO live commit ${commit ? commit.slice(0, 7) : "unknown (no version endpoint yet)"}`,
  );
  console.log(lines.at(-1));
}

// How far the move to Lethela's own server is (docs/IN_HOUSE_HOSTING.md). Only told, never failed on.
const move = await get("https://lethela.milkcybercreatives.co.za/move-status", {
  redirect: "manual",
});
const moveText = move.response
  ? move.response.status === 200
    ? (await move.response.text()).trim().slice(0, 300)
    : `answers ${move.response.status}, so it has its database`
  : move.error?.message;
lines.push(`INFO own server: ${moveText}`);
console.log(lines.at(-1));

// 2. The bare domain reaches the site
const apexResult = await get(`${apex}/?check=${Date.now()}`);
log(
  Boolean(apexResult.response?.ok) && apexResult.response.url.includes("lethela.co.za"),
  `${apex}/ -> ${apexResult.response?.status ?? apexResult.error?.message} (ends at ${apexResult.response?.url ?? "-"})`,
);

// 3. Public pages on the main domain
for (const page of pages) {
  const url = `${primary}${page.path}${page.path.includes("?") ? "&" : "?"}check=${Date.now()}`;
  const { response, body, error, ms } = await get(url);
  if (!response) {
    log(false, `${page.path} -> ${error?.message}`);
    continue;
  }
  // "A|B" passes when the page contains either text.
  const missing = (page.contains || []).filter(
    (text) => !text.split("|").some((option) => body.includes(option)),
  );
  const ok = (page.status ? response.status === page.status : response.ok) && missing.length === 0;
  // On a pull request the live site still runs the old code, so a check for behaviour the
  // pull request adds is only reported.
  if (!ok && page.status && process.env.LIVE_CHECK_PULL_REQUEST === "true") {
    lines.push(`NOTE ${page.path} -> ${response.status} (expected ${page.status} once merged)`);
    console.log(lines.at(-1));
    continue;
  }
  log(
    ok,
    `${page.path} -> ${response.status} in ${ms} ms${missing.length ? `, missing "${missing.join('", "')}"` : ""}`,
  );
}

// 4. Photos on the homepage really load (on 22 Dec 2026 every page answered 200 while every
// product photo was refused with 402).
const home = await get(`${primary}/?check=${Date.now()}`);
const photos = [
  ...new Set(
    [...(home.body || "").matchAll(/<img[^>]*?\ssrc="([^"]+)"/g)]
      .map((match) => match[1].replaceAll("&amp;", "&"))
      .filter((src) => !src.startsWith("data:")),
  ),
].slice(0, 12);
const brokenPhotos = [];
for (const src of photos) {
  const { response, error } = await get(new URL(src, primary).href);
  const isImage = response?.headers.get("content-type")?.startsWith("image/");
  if (!response?.ok || !isImage) brokenPhotos.push(response?.status ?? error?.message);
}
const photosOk = photos.length > 0 && brokenPhotos.length === 0;
const photoText = `homepage photos: ${photos.length - brokenPhotos.length} of ${photos.length} load${brokenPhotos.length ? ` (answers: ${[...new Set(brokenPhotos)].join(", ")})` : ""}`;
if (!photosOk && process.env.LIVE_CHECK_PULL_REQUEST === "true") {
  lines.push(`NOTE ${photoText} on today's live site`);
  console.log(lines.at(-1));
} else {
  log(photosOk, photoText);
}

// 5. The sitemap's first lastmod shows when the live build ran
const sitemap = await get(`${primary}/sitemap.xml?check=${Date.now()}`);
const lastmod = sitemap.body?.match(/<lastmod>([^<]+)<\/lastmod>/)?.[1];
lines.push(`INFO sitemap lastmod ${lastmod || "unknown"}`);
console.log(lines.at(-1));

// 6. Online payment: orders are paid online only, so Ozow must be set up and cash must be off
const payment = await get(`${primary}/api/checkout/payment-options?check=${Date.now()}`);
let options = null;
try {
  options = JSON.parse(payment.body || "");
} catch {}
if (options?.ok) {
  lines.push(
    `INFO online payment ${options.online ? "set up" : "NOT set up (OZOW_SITE_CODE / OZOW_PRIVATE_KEY missing)"}` +
      `${options.testMode === true ? ", Ozow in TEST mode" : options.testMode === false ? ", Ozow live mode" : ""}` +
      `, cash on delivery ${options.cash ? "on" : "off"}`,
  );
  console.log(lines.at(-1));
} else {
  lines.push(`INFO payment options -> ${payment.response?.status ?? payment.error?.message}`);
  console.log(lines.at(-1));
}

// 7. How close Lethela is to real orders: counts only, no names or contact details
const readiness = await get(`${primary}/api/ops/readiness?check=${Date.now()}`);
let summary = null;
try {
  summary = JSON.parse(readiness.body || "");
} catch {}
if (summary?.ok) {
  const missing = (counts) =>
    Object.entries(counts || {})
      .map(([label, count]) => `${label} ${count}`)
      .join(", ") || "nothing";
  lines.push(
    `INFO stores: ${summary.stores.orderable} of ${summary.stores.registered} can take orders; unfinished ${summary.stores.unfinished} (missing: ${missing(summary.stores.missing)})`,
    `INFO riders: ${summary.riders.ready} of ${summary.riders.registered} can deliver, ${summary.riders.online} online now; unfinished ${summary.riders.unfinished} (missing: ${missing(summary.riders.missing)})`,
  );
  console.log(lines.slice(-2).join("\n"));
  if (typeof summary.orderingOpen === "boolean") {
    // The owner's conditions for opening ordering (26 Dec 2026). The real test order and refund
    // is the owner's to confirm, so it is only named here.
    const waiting = [
      summary.stores.orderable > 0 ? null : "a store that can take orders",
      summary.riders.ready > 0 ? null : "a rider who can deliver",
      summary.reminders?.emailSetUp && !summary.reminders?.lastError ? null : "working email",
      summary.reminders?.whatsappSetUp && summary.reminders?.adminWhatsAppSet
        ? null
        : "order alerts to the owner",
    ].filter(Boolean);
    lines.push(
      `INFO ordering ${summary.orderingOpen ? "OPEN" : "closed by the owner"}; Google sign-in ${summary.googleSignIn ? "on" : "off"}; before opening: ${[...waiting, "one real test order and refund, confirmed by the owner"].join(", ")}`,
    );
    console.log(lines.at(-1));
  }
  if (summary.doNotContact) {
    lines.push(
      `INFO do not contact: ${summary.doNotContact.stores} store(s) that left Lethela, ${summary.doNotContact.emails} email address(es) blocked`,
    );
    console.log(lines.at(-1));
  }
  const printedLines = lines.length;
  const reminders = summary.reminders;
  if (reminders) {
    lines.push(
      `INFO messages: email ${reminders.emailSetUp ? "set up" : "NOT set up"}, WhatsApp ${reminders.whatsappSetUp === true ? "set up" : reminders.whatsappSetUp === false ? "NOT set up (TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN / TWILIO_WHATSAPP_FROM)" : "unknown"}` +
        `${reminders.adminWhatsAppSet === false ? "; admin WhatsApp number NOT set (ADMIN_NOTIFICATION_WHATSAPP_TO)" : reminders.adminWhatsAppSet === true ? "; admin WhatsApp number set" : ""}` +
        `; last WhatsApp error ${reminders.lastWhatsAppError ? `${reminders.lastWhatsAppError.at}: ${reminders.lastWhatsAppError.reason}` : "none recorded"}`,
      `INFO profile reminders: ${reminders.emailsSent} emails to ${reminders.people} people, last ${reminders.lastSentAt || "never"}${reminders.emailSetUp ? "" : " (email NOT set up: RESEND_API_KEY / ADMIN_NOTIFICATION_EMAIL_FROM)"}` +
        `${reminders.lastError ? `; last email error ${reminders.lastError.at}: ${reminders.lastError.reason}` : ""}`,
    );
  }
  const uploads = summary.uploads;
  if (uploads) {
    lines.push(
      `INFO uploads: storage ${uploads.storage}; last upload error ${uploads.lastError ? `${uploads.lastError.at}: ${uploads.lastError.reason}` : "none recorded"}`,
    );
  }
  console.log(lines.slice(printedLines).join("\n"));
} else {
  // Readiness answers 503 when the database does not answer: sign-in, stores and orders are then
  // down although the pages still open. A pull request can't fix that, so only report it there.
  const down = readiness.response?.status === 503;
  const onPullRequest = process.env.LIVE_CHECK_PULL_REQUEST === "true";
  if (down && !onPullRequest) failed = true;
  lines.push(
    down
      ? `${onPullRequest ? "INFO" : "FAIL"} the live database does not answer (readiness 503): check the lethela-postgres project in Neon`
      : `INFO readiness -> ${readiness.response?.status ?? readiness.error?.message}`,
  );
  console.log(lines.at(-1));
}

if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    `## Live site check\n\n\`\`\`\n${lines.join("\n")}\n\`\`\`\n`,
  );
}

if (failed) process.exitCode = 1;
