import Link from "next/link";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { auth } from "@/auth";
import { ADMIN_ACCESS_COOKIE_NAME, readAdminAccessToken } from "@/lib/admin-access";
import { getCatalogMode } from "@/lib/catalog-runtime";
import { hasWhatsAppChannel } from "@/lib/notification-channels";
import { isGoogleAuthEnabled } from "@/lib/google-auth";
import { isOrderingPaused } from "@/lib/ordering";
import { getOperatingSummary } from "@/lib/profile-nudges";
import { withQueryTimeout } from "@/lib/query-timeout";
import { getVisitorReportChannelStatus } from "@/lib/visitor-report-data";
import { formatSaDateTime } from "@/lib/sa-date";
import { hasStorageConfig, storageProvider } from "@/server/supabase";
import { hasWebPushConfig } from "@/lib/web-push";
import { prisma, prismaRuntimeInfo } from "@/server/db";
import { CONFIRMED_PAYMENT_STATUSES } from "@/lib/payment-status";

function configured(name: string) {
  return Boolean(process.env[name]?.trim());
}

function falseFlag(name: string) {
  return process.env[name]?.trim() === "false";
}

function numberSetting(name: string, fallback: number) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

function absoluteSqliteUrl(value = "") {
  if (!value.startsWith("file:")) return false;
  const body = value.slice("file:".length);
  return body.startsWith("/") || /^[A-Za-z]:\//.test(body);
}

function productionDatabaseReady() {
  if (prismaRuntimeInfo.provider === "postgresql" && prismaRuntimeInfo.scalable) return true;
  return prismaRuntimeInfo.provider === "sqlite" && absoluteSqliteUrl(prismaRuntimeInfo.url);
}

function durableStorageReady() {
  if (storageProvider() === "supabase" || storageProvider() === "database") return true;
  return (
    storageProvider() === "local" &&
    configured("STORAGE_LOCAL_DIR") &&
    configured("STORAGE_PUBLIC_PATH")
  );
}

function ChecklistItem({ label, ok, detail }: { label: string; ok: boolean; detail: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-semibold">{label}</h2>
          <p className="mt-1 text-sm text-slate-600">{detail}</p>
        </div>
        <span
          className={`shrink-0 rounded-full border px-3 py-1 text-xs font-semibold ${
            ok ? "border-emerald-200 text-emerald-800" : "border-amber-200 text-amber-800"
          }`}
        >
          {ok ? "Ready" : "Action"}
        </span>
      </div>
    </div>
  );
}

export default async function LaunchChecklistPage() {
  const cookieStore = await cookies();
  const hasAdminCookie = Boolean(
    readAdminAccessToken(cookieStore.get(ADMIN_ACCESS_COOKIE_NAME)?.value?.trim() || ""),
  );
  const session = await auth().catch(() => null);
  if (!hasAdminCookie && session?.user?.role !== "ADMIN") {
    redirect("/owner-access");
  }

  // Approving a store sets it to APPROVED; older stores may still say ACTIVE.
  const approvedStore = { isActive: true, status: { in: ["ACTIVE", "APPROVED"] } };
  const [operating, activeProducts, menuItems, paidOrders] = await Promise.all([
    // Counts only finished stores and riders: many approved accounts still miss the basics.
    getOperatingSummary().catch(() => null),
    withQueryTimeout(
      prisma.product.count({
        where: { inStock: true, status: "APPROVED", vendor: approvedStore },
      }),
      0,
    ),
    // A store can sell from its menu alone, so published menu items count too.
    withQueryTimeout(
      prisma.item.count({ where: { draft: false, isAlcohol: false, vendor: approvedStore } }),
      0,
    ),
    withQueryTimeout(
      prisma.order.count({ where: { paymentStatus: { in: CONFIRMED_PAYMENT_STATUSES } } }),
      0,
    ),
  ]);

  const activeItems = activeProducts + menuItems;
  const readyStores = operating?.stores.orderable ?? 0;
  const readyRiders = operating?.riders.ready ?? 0;
  const missingText = (missing: Record<string, number> | undefined) =>
    Object.entries(missing ?? {})
      .sort((a, b) => b[1] - a[1])
      .map(([label, count]) => `${label.toLowerCase()} (${count})`)
      .join(", ");
  const storesMissing = missingText(operating?.stores.missing);
  const ridersMissing = missingText(operating?.riders.missing);
  const emailError = operating?.reminders.lastError;

  const pilotMinimums = {
    vendors: numberSetting("MIN_PILOT_VENDORS", 1),
    products: numberSetting("MIN_PILOT_PRODUCTS", 5),
    riders: numberSetting("MIN_PILOT_RIDERS", 1),
    paidOrders: numberSetting("MIN_PILOT_PAID_ORDERS", 1),
  };
  const publicMinimums = {
    vendors: numberSetting("MIN_PUBLIC_VENDORS", 3),
    products: numberSetting("MIN_PUBLIC_PRODUCTS", 20),
    riders: numberSetting("MIN_PUBLIC_RIDERS", 2),
    paidOrders: numberSetting("MIN_PUBLIC_PAID_ORDERS", 5),
  };

  const checks = [
    {
      label: "Customers can order",
      ok: !isOrderingPaused(),
      detail: isOrderingPaused()
        ? "Ordering is closed by the owner. Only the owner account can pay, for a real test payment."
        : "Ordering is open.",
    },
    {
      label: "Production database",
      ok: productionDatabaseReady(),
      detail: `Provider: ${prismaRuntimeInfo.provider}. Scalable: ${prismaRuntimeInfo.scalable}.`,
    },
    {
      label: "Live Ozow configuration",
      ok:
        configured("OZOW_SITE_CODE") &&
        configured("OZOW_PRIVATE_KEY") &&
        falseFlag("OZOW_IS_TEST") &&
        falseFlag("NEXT_PUBLIC_OZOW_IS_TEST"),
      detail:
        "Ozow keys are configured and test flags are false. Orders are paid online only, so customers cannot pay until this is done.",
    },
    {
      label: "Real paid order proof",
      ok: paidOrders >= pilotMinimums.paidOrders,
      detail: `${paidOrders}/${pilotMinimums.paidOrders} paid proof order(s) recorded. Run low-value live payments before scaling traffic.`,
    },
    {
      label: "Stores ready to take orders",
      ok:
        getCatalogMode() === "live" &&
        readyStores >= pilotMinimums.vendors &&
        activeItems >= pilotMinimums.products,
      detail: `${readyStores} of ${operating?.stores.registered ?? 0} stores have everything an order needs, with ${activeItems} products or menu items on sale.${storesMissing ? ` Still missing: ${storesMissing}.` : ""}`,
    },
    {
      label: "Riders ready to deliver",
      ok: readyRiders >= pilotMinimums.riders,
      detail: `${readyRiders} of ${operating?.riders.registered ?? 0} riders have finished their profile.${ridersMissing ? ` Still missing: ${ridersMissing}.` : ""}`,
    },
    {
      label: "Email sending",
      ok: Boolean(operating?.reminders.emailSetUp) && !emailError,
      detail: !operating?.reminders.emailSetUp
        ? "Set RESEND_API_KEY and the sender address in Vercel, so password resets and order emails go out."
        : emailError
          ? `The last reminder email was refused on ${formatSaDateTime(emailError.at)}: ${emailError.reason}`
          : "Email is set up and no reminder has been refused.",
    },
    {
      label: "Order alerts to the owner",
      ok: Boolean(operating?.reminders.adminWhatsAppSet),
      detail: operating?.reminders.adminWhatsAppSet
        ? "Order alerts go to the owner's WhatsApp number."
        : "Set ADMIN_NOTIFICATION_WHATSAPP_TO in Vercel to get order alerts on WhatsApp.",
    },
    {
      label: "Google sign-in",
      ok: isGoogleAuthEnabled(),
      detail: isGoogleAuthEnabled()
        ? "The Google button shows on the sign-in and sign-up pages."
        : "The Google button is hidden until GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are set in Vercel.",
    },
    {
      label: "Public marketing gate",
      ok:
        readyStores >= publicMinimums.vendors &&
        activeItems >= publicMinimums.products &&
        readyRiders >= publicMinimums.riders &&
        paidOrders >= publicMinimums.paidOrders,
      detail: `${readyStores}/${publicMinimums.vendors} vendor(s), ${activeItems}/${publicMinimums.products} item(s), ${readyRiders}/${publicMinimums.riders} rider(s), ${paidOrders}/${publicMinimums.paidOrders} paid proof order(s).`,
    },
    {
      label: "Durable uploads",
      ok: hasStorageConfig() && durableStorageReady(),
      detail: `Storage provider: ${storageProvider()}. Local storage requires a persistent upload directory.`,
    },
    {
      label: "Vendor WhatsApp order alerts",
      ok: hasWhatsAppChannel(),
      detail: "Paid Ozow orders are sent to the vendor phone number and still appear on dashboard.",
    },
    {
      label: "Daily visitor report",
      ok: getVisitorReportChannelStatus().whatsapp,
      detail: getVisitorReportChannelStatus().whatsapp
        ? "Yesterday's visitors go to the admin WhatsApp number(s) every morning at about 07:00, and by email where set."
        : getVisitorReportChannelStatus().email
          ? "The 07:00 visitor report goes by email only. Set ADMIN_NOTIFICATION_WHATSAPP_TO and the Twilio WhatsApp keys to get it on WhatsApp too."
          : "Set ADMIN_NOTIFICATION_WHATSAPP_TO (with the Twilio WhatsApp keys) or ADMIN_NOTIFICATION_EMAILS so the 07:00 visitor report can be sent.",
    },
    {
      label: "Facebook and Instagram retargeting",
      ok: configured("NEXT_PUBLIC_META_PIXEL_ID") && configured("META_CONVERSIONS_API_TOKEN"),
      detail:
        "Set NEXT_PUBLIC_META_PIXEL_ID and META_CONVERSIONS_API_TOKEN from Meta Events Manager. Visits, add to cart, checkout and purchases then build ad audiences, only for visitors who accept cookies.",
    },
    {
      label: "Sentry monitoring",
      ok: configured("SENTRY_DSN"),
      detail: "Sentry DSN catches production runtime errors.",
    },
    {
      label: "Realtime updates",
      ok:
        configured("PUSHER_APP_ID") &&
        configured("PUSHER_KEY") &&
        configured("PUSHER_SECRET") &&
        configured("NEXT_PUBLIC_PUSHER_KEY"),
      detail: "Pusher enables live order status and rider location updates.",
    },
    {
      label: "Web push",
      ok: hasWebPushConfig(),
      detail: "VAPID keys are configured for browser notifications.",
    },
  ];

  return (
    <main className="min-h-screen bg-[#f4f6fb] text-slate-900">
      <section className="container py-10">
        <Link href="/admin" className="text-sm underline">
          Back to admin
        </Link>
        <p className="mt-6 text-xs uppercase tracking-[0.16em] text-lethela-primary">
          Owner operating checklist
        </p>
        <h1 className="mt-3 text-3xl font-bold">Operating readiness</h1>
        <p className="mt-3 max-w-2xl text-sm text-slate-600">
          This owner-only checklist separates code readiness from external configuration, real
          vendor supply, approved rider capacity and paid-order proof.
        </p>
        <div className="mt-6 grid gap-3">
          {checks.map((check) => (
            <ChecklistItem key={check.label} {...check} />
          ))}
        </div>
      </section>
    </main>
  );
}
