import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import AdminPortalKeyForm from "@/components/AdminPortalKeyForm";
import PageShell from "@/components/PageShell";
import { Button } from "@/components/ui/button";
import { ADMIN_ACCESS_COOKIE_NAME, readAdminAccessToken } from "@/lib/admin-access";
import { getAdminPortalPath } from "@/lib/admin-portal";
import { isAdminRole } from "@/lib/auth-security";
import { buildNoIndexMetadata } from "@/lib/seo";

export const metadata: Metadata = buildNoIndexMetadata({
  title: "Owner Access",
  description: "Private Lethela owner access page.",
  path: getAdminPortalPath(),
});

export default async function OwnerAccessPage() {
  const session = await auth().catch(() => null);
  const isSignedInAdmin = Boolean(session?.user?.id && isAdminRole(session.user.role));
  const allowDevBypass =
    process.env.NODE_ENV !== "production" && process.env.ALLOW_DEV_ADMIN_BYPASS === "true";

  if (isSignedInAdmin && session?.user?.id) {
    if (allowDevBypass) redirect("/admin");

    const cookieStore = await cookies();
    const tokenValue = cookieStore.get(ADMIN_ACCESS_COOKIE_NAME)?.value;
    const token = tokenValue ? readAdminAccessToken(tokenValue) : null;
    if (token?.sub === session.user.id) redirect("/admin");
  }

  return (
    <PageShell contentClassName="max-w-xl">
      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 md:p-8">
        <p className="text-xs uppercase tracking-[0.16em] text-slate-500">Owner access</p>
        <h1 className="mt-2 text-3xl font-bold">Manage Lethela</h1>
        <p className="mt-3 max-w-2xl text-sm text-slate-600">
          Sign in with an authorised Lethela owner account, then confirm this browser before opening
          the command centre.
        </p>

        {!isSignedInAdmin ? (
          <div className="mt-6 rounded-xl border border-slate-200 p-4">
            <h2 className="text-sm font-semibold uppercase tracking-[0.12em] text-slate-600">
              Secure owner sign in
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Use your authorised Google or email account first. Owner access remains separate from
              ordinary customer, vendor and rider accounts.
            </p>
            <div className="mt-4">
              <Link href="/signin?callbackUrl=/owner-access">
                <Button className="h-11 w-full bg-lethela-primary text-white hover:opacity-90">
                  Continue to owner sign in
                </Button>
              </Link>
            </div>
          </div>
        ) : (
          <div className="mt-6">
            <p className="text-sm text-slate-600">
              Your owner account is signed in. Confirm this browser to unlock admin operations. You
              do not need a separate admin key for normal owner access.
            </p>
            <AdminPortalKeyForm requireKey={false} />
          </div>
        )}

        {session?.user?.id && !isSignedInAdmin ? (
          <details className="mt-4 rounded-xl border border-slate-200 p-4">
            <summary className="cursor-pointer text-sm font-semibold text-slate-700">
              First owner setup
            </summary>
            <p className="mt-3 text-sm text-slate-600">
              This signed-in account is not yet an owner. Use the one-time approval key only for
              initial setup or recovery.
            </p>
            <AdminPortalKeyForm />
          </details>
        ) : null}
      </div>
    </PageShell>
  );
}
