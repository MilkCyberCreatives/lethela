import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test, { mock } from "node:test";

async function source(path: string) {
  return readFile(new URL(`../${path}`, import.meta.url), "utf8");
}

test("a step that throws is reported as failed, logged, and does not stop the job", async () => {
  const { runCronStep } = await import("../src/lib/cron-steps");
  const logged = mock.method(console, "error", () => {});
  try {
    const result = await runCronStep("orderSweep", async () => {
      throw new Error("database unreachable");
    });
    assert.deepEqual(result, { step: "orderSweep", ok: false, failed: 0 });
    assert.equal(logged.mock.callCount(), 1);
    assert.match(String(logged.mock.calls[0].arguments[0]), /orderSweep/);
  } finally {
    logged.mock.restore();
  }
});

test("a step's own count of failed items (unsent messages, crashed checks) is carried through", async () => {
  const { runCronStep } = await import("../src/lib/cron-steps");
  assert.deepEqual(await runCronStep("profileNudges", async () => ({ sent: 0, failed: 4 })), {
    step: "profileNudges",
    ok: true,
    failed: 4,
  });
  // Results without a usable count (or nothing at all) mean nothing failed.
  for (const value of [
    undefined,
    null,
    { sent: 2 },
    { ran: false },
    { failed: "x" },
    { failed: -1 },
  ]) {
    const result = await runCronStep("step", async () => value);
    assert.equal(result.failed, 0, JSON.stringify(value));
    assert.equal(result.ok, true);
  }
});

test("all steps fine: ok true, HTTP 200", async () => {
  const { summarizeCronSteps } = await import("../src/lib/cron-steps");
  assert.deepEqual(
    summarizeCronSteps([
      { step: "orderSweep", ok: true, failed: 0 },
      { step: "profileNudges", ok: true, failed: 0 },
    ]),
    { status: 200, body: { ok: true, failedSteps: [], failedItems: {} } },
  );
});

test("messages that could not be sent: ok false but HTTP 200, with counts per step", async () => {
  const { summarizeCronSteps } = await import("../src/lib/cron-steps");
  assert.deepEqual(
    summarizeCronSteps([
      { step: "orderSweep", ok: true, failed: 0 },
      { step: "profileNudges", ok: true, failed: 3 },
    ]),
    { status: 200, body: { ok: false, failedSteps: [], failedItems: { profileNudges: 3 } } },
  );
});

test("a crashed step makes the job answer HTTP 500 and names the step", async () => {
  const { summarizeCronSteps } = await import("../src/lib/cron-steps");
  assert.deepEqual(
    summarizeCronSteps([
      { step: "orderSweep", ok: false, failed: 0 },
      { step: "autoApproval", ok: true, failed: 0 },
      { step: "profileNudges", ok: true, failed: 1 },
    ]),
    {
      status: 500,
      body: { ok: false, failedSteps: ["orderSweep"], failedItems: { profileNudges: 1 } },
    },
  );
});

test("the order sweep endpoint no longer hides failures behind a fixed ok: true", async () => {
  const route = await source("src/app/api/cron/order-sweep/route.ts");
  assert.doesNotMatch(route, /\.catch\(\(\) => null\)/);
  assert.doesNotMatch(route, /\{ ok: true \}/);
  for (const step of ["autoApproval", "orderSweep", "approvalBroadcast", "profileNudges"]) {
    assert.match(route, new RegExp(`runCronStep\\("${step}"`), step);
  }
  assert.match(route, /summarizeCronSteps\(results\)/);
  assert.match(route, /NextResponse\.json\(body, \{ status,/);
});

test("the daily onboarding reminder cron reports failures the same way and keeps its secret", async () => {
  const route = await source("src/app/api/cron/onboarding-reminders/route.ts");
  assert.match(route, /CRON_SECRET/);
  assert.doesNotMatch(route, /\.catch\(\(\) => \(\{ sent: 0 \}\)\)/);
  assert.match(route, /runCronStep\("profileNudges"/);
  assert.match(route, /summarizeCronSteps\(\[step\]\)/);
});

test("reminders and order chases count messages that failed instead of dropping them", async () => {
  const nudges = await source("src/lib/profile-nudges.ts");
  assert.match(nudges, /return "failed";/);
  assert.match(nudges, /return \{ sent, failed \};/);
  // A failed reminder is still released for a later retry and its error kept for the live check.
  assert.match(nudges, /releaseOrderNotification\(nudgeId, key, "email"\)/);
  assert.match(nudges, /recordNudgeError\(error\)/);

  const sweep = await source("src/lib/order-automation.ts");
  assert.doesNotMatch(
    sweep,
    /(remindStoreOfPaidOrder|remindRiderOfPickup|notifyAdminsOfOrder)\([^)]*\)\.catch\(\(\) => null\)/,
  );
  assert.equal((sweep.match(/\.catch\(countFailure\)/g) || []).length, 7);
  assert.match(sweep, /reminders, escalations, failed \}/);
});

test("the scheduled GitHub run fails on a crash and warns about failed items", async () => {
  const workflow = await source(".github/workflows/order-sweep.yml");
  assert.match(workflow, /curl --fail /);
  assert.match(workflow, /https:\/\/www\.lethela\.co\.za\/api\/cron\/order-sweep/);
  assert.match(workflow, /jq -r '\.ok'/);
  assert.match(workflow, /::warning title=Order sweep::/);
});

test("approval emails count refused sends as failed, not sent, and keep their batch pacing", async () => {
  const broadcast = await source("src/lib/approval-broadcast.ts");
  // A refused email is reported as failed (it used to be counted as sent).
  assert.match(broadcast, /return "failed";/);
  assert.match(broadcast, /return \{ sent, failed \};/);
  // Failed attempts still use up the batch and the gap, and an empty batch still ends the broadcast.
  assert.match(broadcast, /attempted >= MAX_SENDS_PER_RUN/);
  assert.match(broadcast, /if \(attempted === 0\) finished = true;/);
  // The one retry per address is kept.
  assert.match(broadcast, /retry:\$\{recipient\.email\}/);
});

test("automatic approval counts checks that crashed instead of treating them as not ready", async () => {
  const approval = await source("src/lib/auto-approval.ts");
  assert.doesNotMatch(approval, /autoApprove(Vendor|Rider)\([^)]*\)\.catch\(\(\) => false\)/);
  assert.equal((approval.match(/\.catch\(countFailure\)/g) || []).length, 2);
  assert.match(approval, /return \{ vendors: approvedVendors, riders: approvedRiders, failed \};/);
});

test("daily reports say ok only when the admins got them or none was due", async () => {
  for (const name of ["daily-brief", "visitor-report"]) {
    const route = await source(`src/app/api/cron/${name}/route.ts`);
    assert.match(route, /ok: reportOk\(result\?\.status\)/);
    assert.match(
      route,
      /status === "sent" \|\| status === "already-sent" \|\| status === "too-early" \|\| status === "off"/,
    );
    assert.doesNotMatch(route, /ok: Boolean\(result\)/);
  }
  for (const file of ["daily-agents.yml", "visitor-report.yml"]) {
    const workflow = await source(`.github/workflows/${file}`);
    assert.match(workflow, /jq -r '\.ok'/);
    assert.match(workflow, /::warning title=/);
  }
});

test("the readiness report says whether WhatsApp is set up (yes or no only)", async () => {
  const [nudges, liveCheck] = await Promise.all([
    source("src/lib/profile-nudges.ts"),
    source("scripts/live-check.mjs"),
  ]);
  assert.match(nudges, /whatsappSetUp: hasWhatsAppChannel\(\)/);
  assert.match(liveCheck, /WhatsApp \$\{reminders\.whatsappSetUp === true/);
});
