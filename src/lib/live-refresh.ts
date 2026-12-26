import { isOrderingPaused } from "@/lib/ordering";

// The database's plan counts the hours it is awake, and it stays awake for five minutes after
// every request. A dashboard left open all day used to keep it awake all day; on 26 Dec 2026 the
// month's allowance ran out and the live site lost its database.
const PAUSED_REFRESH_MS = 15 * 60_000;

/**
 * How often an open dashboard asks for news. While ordering is closed no order can come in, so it
 * asks every 15 minutes. Dashboards also refresh when someone comes back to the page.
 */
export function liveRefreshMs(normalMs: number, paused = isOrderingPaused()) {
  return paused ? Math.max(normalMs, PAUSED_REFRESH_MS) : normalMs;
}
