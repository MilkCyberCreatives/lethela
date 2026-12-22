import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { isAbandonedOrder } from "@/lib/abandoned-orders";
import { followUpMessage } from "@/lib/follow-up";
import { formatSaDate, formatSaDateTime } from "@/lib/sa-date";

test("only an unpaid order older than a day stops counting as live", () => {
  const now = new Date("2026-12-22T18:00:00Z");
  const old = "2026-06-14T21:50:00Z";
  const recent = "2026-12-22T17:00:00Z";
  assert.equal(
    isAbandonedOrder({ status: "NEW", paymentStatus: "PENDING", createdAt: old }, now),
    true,
  );
  assert.equal(
    isAbandonedOrder({ status: "NEW", paymentStatus: "PENDING", createdAt: recent }, now),
    false,
  );
  // Paid and cash orders always need attention, however old.
  assert.equal(
    isAbandonedOrder({ status: "NEW", paymentStatus: "PAID", createdAt: old }, now),
    false,
  );
  assert.equal(
    isAbandonedOrder({ status: "NEW", paymentStatus: "CASH", createdAt: old }, now),
    false,
  );
});

test("dates read the South African way, in South African time", () => {
  assert.equal(formatSaDate("2026-12-17T23:30:00Z"), "18 Dec 2026");
  assert.match(formatSaDateTime("2026-12-22T18:38:00Z"), /^22 Dec 2026,? 20:38$/);
});

test("the readiness page counts finished stores and riders, not only approved ones", async () => {
  const page = await readFile("src/app/admin/launch-checklist/page.tsx", "utf8");
  assert.match(page, /operating\?\.stores\.orderable/);
  assert.match(page, /operating\?\.riders\.ready/);
  for (const label of ["Email sending", "Google sign-in", "Customers can order"]) {
    assert.ok(page.includes(`label: "${label}"`), label);
  }
});

test("a reminder to an approved store does not promise approval again", () => {
  const text = followUpMessage({ kind: "store", missing: ["Opening hours"], approved: true });
  assert.match(text, /customers can see your store/);
  assert.doesNotMatch(text, /approved automatically/);
});
