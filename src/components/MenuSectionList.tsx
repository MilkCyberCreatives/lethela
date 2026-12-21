// /components/MenuSectionList.tsx
"use client";

import Image from "next/image";
import MealPreferenceControls from "@/components/MealPreferenceControls";
import { Button } from "@/components/ui/button";
import { formatZAR } from "@/lib/format";
import { pushEcommerceEvent, trackVisitorEvent } from "@/lib/visitor";
import { useCart } from "@/store/cart";

type Item = {
  id: string;
  vendorId: string;
  name: string;
  description?: string | null;
  priceCents: number;
  tags: string[];
  image?: string | null;
  isAlcohol?: boolean | null;
};

type Section = {
  id: string;
  title: string;
  items: Item[];
};

export default function MenuSectionList({
  vendorId,
  vendorSlug,
  deliveryFeeCents,
  sections,
}: {
  vendorId: string;
  vendorSlug: string;
  deliveryFeeCents: number;
  sections: Section[];
}) {
  const add = useCart((s) => s.add);

  return (
    <div className="space-y-8">
      {sections.map((s) => (
        <div key={s.id} id={s.id} className="scroll-mt-24">
          <h3 className="text-lg font-semibold">{s.title}</h3>
          <div className="mt-3 space-y-3">
            {s.items.map((it) => (
              <div
                key={it.id}
                className="flex flex-col gap-3 rounded-lg border border-slate-200 p-3 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="flex min-w-0 items-start gap-3 sm:pr-3">
                  {it.image ? (
                    <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-white">
                      <Image
                        src={it.image}
                        alt={it.name}
                        fill
                        sizes="64px"
                        className="object-contain p-1"
                      />
                    </div>
                  ) : null}
                  <div className="min-w-0">
                    <div className="font-medium">{it.name}</div>
                    {it.description ? (
                      <div className="mt-1 text-sm text-slate-600">{it.description}</div>
                    ) : null}
                    {it.tags.length > 0 ? (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {it.tags.slice(0, 3).map((tag) => (
                          <span
                            key={tag}
                            className="rounded-full border border-slate-200 px-2 py-1 text-[10px] text-slate-600"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    ) : null}
                    <div className="mt-2 text-sm text-slate-700">{formatZAR(it.priceCents)}</div>
                    <div className="mt-3 hidden sm:block">
                      <MealPreferenceControls itemId={it.id} />
                    </div>
                  </div>
                </div>
                <div className="sm:hidden">
                  <MealPreferenceControls itemId={it.id} />
                </div>
                <div className="flex w-full items-center gap-2 sm:w-auto">
                  <Button
                    className="min-h-11 w-full bg-lethela-primary sm:w-auto"
                    onClick={() => {
                      add(
                        {
                          itemId: it.id,
                          vendorId: it.vendorId || vendorId,
                          vendorSlug,
                          deliveryFeeCents,
                          name: it.name,
                          priceCents: it.priceCents,
                          image: it.image ?? undefined,
                          isAlcohol:
                            Boolean(it.isAlcohol) ||
                            it.tags.some((tag) => /alcohol|beer|wine|spirit|18/i.test(tag)),
                        },
                        1,
                      );
                      void trackVisitorEvent({
                        type: "product_add",
                        productId: it.id,
                        vendorId: it.vendorId || vendorId,
                        vendorSlug,
                        meta: {
                          name: it.name,
                          tags: it.tags,
                        },
                      });
                      pushEcommerceEvent("add_to_cart", {
                        currency: "ZAR",
                        value: it.priceCents / 100,
                        items: [
                          {
                            item_id: it.id,
                            item_name: it.name,
                            item_brand: vendorSlug,
                            item_category: s.title,
                            item_variant: vendorSlug,
                            price: it.priceCents / 100,
                            quantity: 1,
                          },
                        ],
                      });
                    }}
                  >
                    Add
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
