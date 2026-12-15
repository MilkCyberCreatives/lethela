/**
 * Runs the steps of a scheduled job so that one failing step neither stops the others nor is
 * reported as success.
 *
 * - A step that throws is a crash: the job answers HTTP 500, so the GitHub Actions run fails.
 * - A step that finished but reports `failed > 0` (messages it could not send, or single checks
 *   that crashed) is listed under `failedItems` with `ok: false`, still with HTTP 200, so a
 *   delivery problem (for example an unverified email domain) is visible without turning every
 *   scheduled run red.
 *
 * The cron endpoints are open, so the response only carries step names and counts: never order,
 * store, rider or customer details. Full errors go to the server log.
 */

export type CronStepResult = {
  step: string;
  ok: boolean;
  failed: number;
};

function failedCount(result: unknown) {
  if (!result || typeof result !== "object" || !("failed" in result)) return 0;
  const value = Number((result as { failed: unknown }).failed);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

/** Runs one step. Never rejects: a thrown error becomes `ok: false` and is logged. */
export async function runCronStep(
  step: string,
  run: () => Promise<unknown>,
): Promise<CronStepResult> {
  try {
    const result = await run();
    return { step, ok: true, failed: failedCount(result) };
  } catch (error) {
    console.error(`Scheduled step "${step}" failed.`, error);
    return { step, ok: false, failed: 0 };
  }
}

/** Turns step results into the response body and HTTP status of a scheduled job. */
export function summarizeCronSteps(results: CronStepResult[]) {
  const failedSteps = results.filter((result) => !result.ok).map((result) => result.step);
  const failedItems = Object.fromEntries(
    results.filter((result) => result.failed > 0).map((result) => [result.step, result.failed]),
  ) as Record<string, number>;
  const ok = failedSteps.length === 0 && Object.keys(failedItems).length === 0;
  return {
    status: failedSteps.length > 0 ? 500 : 200,
    body: { ok, failedSteps, failedItems },
  };
}
