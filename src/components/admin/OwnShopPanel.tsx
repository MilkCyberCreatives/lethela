"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import AddStorePanel from "@/components/admin/AddStorePanel";
import { dashButton, Notice, Panel } from "@/components/dashboard/kit/ui";
import { OWN_SHOP } from "@/lib/own-shop";

type OwnShop = { name: string; slug: string; live: boolean; mine: boolean };

// Lethela's own shop: a short form until it exists, then links to run it and see it.
export default function OwnShopPanel({ onCreated }: { onCreated: () => void }) {
  const [shop, setShop] = useState<OwnShop | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/own-shop", { cache: "no-store" });
      const json = await response.json();
      if (!response.ok || !json.ok) throw new Error();
      setShop(json.shop);
      setState("ready");
    } catch {
      setState("failed");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (state === "loading") return null;
  if (state === "failed") {
    return (
      <Notice tone="danger">
        {OWN_SHOP.name} could not be loaded. Refresh the page to try again.
      </Notice>
    );
  }
  if (!shop) {
    return (
      <AddStorePanel
        ownShop
        onCreated={() => {
          void load();
          onCreated();
        }}
      />
    );
  }
  return (
    <Panel
      title={shop.name}
      description={
        shop.live
          ? "Lethela's own shop. Customers can see it."
          : "Lethela's own shop. Customers can't see it yet."
      }
    >
      <div className="flex flex-wrap gap-2">
        {shop.mine ? (
          <Link href="/vendors/dashboard" className={dashButton.primary}>
            Run the shop
          </Link>
        ) : null}
        {shop.live ? (
          <Link href={`/vendors/${shop.slug}`} className={dashButton.secondary}>
            See the shop page
          </Link>
        ) : null}
      </div>
    </Panel>
  );
}
