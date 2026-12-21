"use client";

import { useRouter } from "next/navigation";
import AgeGate from "@/components/AgeGate";

/** The 18+ check on search results. Confirming reloads the results with the drinks shown. */
export default function SearchAgeGate({ query }: { query: string }) {
  const router = useRouter();
  return (
    <AgeGate
      onAccept={() => router.refresh()}
      declineHref={`/search?q=${encodeURIComponent(query)}`}
    />
  );
}
