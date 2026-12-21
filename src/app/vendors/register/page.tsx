import type { Metadata } from "next";
import Link from "next/link";
import AuthShell from "@/components/auth/AuthShell";
import OnboardingPreview from "@/components/auth/OnboardingPreview";
import SignupFaq from "@/components/auth/SignupFaq";
import VendorSignupForm from "@/components/VendorSignupForm";
import { isGoogleAuthEnabled } from "@/lib/google-auth";

export const metadata: Metadata = {
  title: "Sell food and groceries online",
  description:
    "Take your spaza shop, kota takeaway or grocery store online with Lethela, the South African township delivery app. Lethela runs the delivery. Sign-up is free.",
  alternates: { canonical: "/vendors/register" },
  openGraph: {
    title: "Sell food and groceries online | Lethela",
    description:
      "Take your spaza shop, kota takeaway or grocery store online with Lethela, the South African township delivery app. Lethela runs the delivery. Sign-up is free.",
    url: "/vendors/register",
  },
  twitter: {
    title: "Sell food and groceries online | Lethela",
    description:
      "Take your spaza shop, kota takeaway or grocery store online with Lethela, the South African township delivery app. Lethela runs the delivery. Sign-up is free.",
  },
};

export default function VendorRegisterPage() {
  return (
    <AuthShell
      title="Create your vendor account"
      supportingText="Just your email and a password for now. Build your store profile in your dashboard."
      audience="vendor"
      showRoleTabs
      after={
        <>
          <OnboardingPreview accountType="vendor" />
          <p className="mt-4 text-sm text-slate-600">
            New to Lethela?{" "}
            <Link
              href="/vendors/guide"
              className="font-semibold text-lethela-primary hover:underline"
            >
              Read the vendor onboarding guide
            </Link>{" "}
            to see everything you need to go live.
          </p>
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
            <p className="font-semibold text-slate-900">Want customers to see you first?</p>
            <p className="mt-1">
              Once your shop is live you can book a sponsored spot at the top of the Lethela home
              page.{" "}
              <Link
                href="/advertise"
                className="font-semibold text-lethela-primary hover:underline"
              >
                See advertising spots
              </Link>
            </p>
          </div>
          <SignupFaq accountType="vendor" />
        </>
      }
    >
      <VendorSignupForm googleEnabled={isGoogleAuthEnabled()} />
    </AuthShell>
  );
}
