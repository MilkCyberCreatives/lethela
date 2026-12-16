import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { getCustomerVisibility } from "@/lib/customer-visibility";

const ready = {
  name: "Mama Joy's Kitchen",
  slug: "mama-joys-kitchen",
  isActive: true,
  temporaryClosed: false,
  missing: [],
  orderableItemCount: 2,
};

test("an approved store with everything in place is shown to customers", () => {
  assert.deepEqual(getCustomerVisibility(ready), { shown: true, reasons: [] });
});

test("each reason a store is hidden is listed", () => {
  const result = getCustomerVisibility({
    ...ready,
    isActive: false,
    temporaryClosed: true,
    missing: ["Opening hours"],
  });
  assert.equal(result.shown, false);
  assert.deepEqual(result.reasons, [
    "Switched off in admin",
    "Store has marked itself temporarily closed",
    "Missing: opening hours",
  ]);
});

test("items that are not orderable yet are reported once", () => {
  const unapproved = getCustomerVisibility({ ...ready, orderableItemCount: 0 });
  assert.deepEqual(unapproved.reasons, ["No approved, in-stock product or published menu item"]);
  const none = getCustomerVisibility({
    ...ready,
    orderableItemCount: 0,
    missing: ["Products or menu"],
  });
  assert.deepEqual(none.reasons, ["Missing: products or menu"]);
});

test("demo and hidden stores are explained", () => {
  const result = getCustomerVisibility({ ...ready, name: "Demo Store", slug: "demo-store" });
  assert.deepEqual(result.reasons, ["Name or link marks it as a demo or test store"]);
});

test("the admin list uses the same item rule as the public store list", async () => {
  const [route, home, admin] = await Promise.all(
    ["src/app/api/admin/vendors/route.ts", "src/lib/home-data.ts", "src/app/admin/page.tsx"].map(
      (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8"),
    ),
  );
  assert.match(home, /isAlcohol: false, inStock: true, status: "APPROVED"/);
  assert.match(home, /items: \{ some: \{ draft: false, isAlcohol: false \} \}/);
  assert.match(route, /status: "APPROVED",\s+inStock: true,\s+isAlcohol: false/);
  assert.match(route, /draft: false, isAlcohol: false/);
  assert.match(route, /temporaryClosed: true/);
  assert.match(admin, /Customers can&apos;t see this store yet/);
});
