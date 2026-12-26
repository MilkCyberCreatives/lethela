import assert from "node:assert/strict";
import test from "node:test";
import { liveRefreshMs } from "../src/lib/live-refresh";

test("open dashboards ask rarely while ordering is closed and normally once it opens", () => {
  assert.equal(liveRefreshMs(15_000, true), 900_000);
  assert.equal(liveRefreshMs(15_000, false), 15_000);
  assert.equal(liveRefreshMs(3_600_000, true), 3_600_000);
});
