import Link from "next/link";
import PageShell from "@/components/PageShell";

type SearchParams = Promise<{ ref?: string }> | { ref?: string };

export default async function CancelPage({ searchParams }: { searchParams: SearchParams }) {
  const { ref } = await Promise.resolve(searchParams);

  return (
    <PageShell contentClassName="max-w-2xl">
      <h1 className="text-2xl font-bold text-yellow-700">Payment cancelled</h1>
      <p className="mt-2 text-slate-700">
        Your order was not completed. Reference:{" "}
        <span className="font-semibold">{ref ?? "N/A"}</span>
      </p>
      <div className="mt-6">
        <Link href="/checkout" className="underline">
          Return to checkout
        </Link>
      </div>
    </PageShell>
  );
}
