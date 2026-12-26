import { NextResponse } from "next/server";
import { runOrderSweep } from "@/lib/order-automation";
import { autoApproveReadyAccounts } from "@/lib/auto-approval";
import { runApprovalBroadcast } from "@/lib/approval-broadcast";
import { retireDepartedStores } from "@/lib/departed-store-retirement";
import { runProfileNudges } from "@/lib/profile-nudges";
import { runCronStep, summarizeCronSteps } from "@/lib/cron-steps";

export const dynamic = "force-dynamic";
// The one-off approval emails send in small, spaced batches.
export const maxDuration = 60;

// Called every few minutes by .github/workflows/order-sweep.yml so stuck orders
// are chased even when nobody has a Lethela page open. It needs no secret: the
// sweep runs at most once a minute, only sends messages that are due (each once
// per order) and returns nothing about any order: only which steps failed and how many
// messages or checks failed (see src/lib/cron-steps.ts). A step that crashes makes this
// answer 500, so the scheduled GitHub run fails instead of showing success.
export async function GET() {
  // Stores that left Lethela are hidden first, once, without a message to anyone.
  const departed = await runCronStep("departedStores", async () => {
    await retireDepartedStores();
  });
  // Stores and riders who finished their profile without pressing Submit go live here.
  const approvals = runCronStep("autoApproval", () => autoApproveReadyAccounts());
  const sweep = await runCronStep("orderSweep", () => runOrderSweep());
  const results = [departed, sweep, await approvals];
  // Tells everyone who already had an account that it is approved (once each).
  results.push(await runCronStep("approvalBroadcast", () => runApprovalBroadcast()));
  // Reminds unfinished stores and riders what is still missing (daytime, at most 3 times).
  results.push(await runCronStep("profileNudges", () => runProfileNudges()));

  const { status, body } = summarizeCronSteps(results);
  return NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });
}
