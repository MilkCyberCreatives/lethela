import Link from "next/link";
import PageShell from "@/components/PageShell";
import CheckoutSuccessContent from "@/components/CheckoutSuccessContent";

type SearchParams = Promise<{ ref?: string; t?: string }> | { ref?: string; t?: string };

export default async function SuccessPage({ searchParams }: { searchParams: SearchParams }) {
  const { ref, t } = await Promise.resolve(searchParams);
  const cleanRef = typeof ref === "string" ? ref.trim() : "";
  const trackingToken = typeof t === "string" ? t.trim() : "";

  if (!cleanRef) {
    return (
      <PageShell contentClassName="max-w-2xl">
        <h1 className="text-2xl font-bold text-yellow-700">Order reference unavailable</h1>
        <p className="mt-2 text-slate-700">We could not verify this payment return.</p>
        <div className="mt-4 flex gap-4">
          <Link href="/checkout" className="underline">
            Return to checkout
          </Link>
          <Link href="/" className="underline">
            Back to home
          </Link>
        </div>
      </PageShell>
    );
  }

  return (
    <PageShell contentClassName="max-w-2xl">
      <CheckoutSuccessContent
        refId={cleanRef}
        trackingToken={trackingToken}
        isSandbox={process.env.OZOW_IS_TEST === "true"}
      />
    </PageShell>
  );
}
