import test from "node:test";
import assert from "node:assert/strict";
import { canBypassOrderingPause, isOrderingPausedFor } from "../src/lib/ordering";

test("only the platform owner may pay while ordering is paused", () => {
  const before = process.env.NEXT_PUBLIC_ORDERING_PAUSED;
  process.env.NEXT_PUBLIC_ORDERING_PAUSED = "true";
  try {
    assert.equal(isOrderingPausedFor("OWNER"), false);
    for (const role of ["ADMIN", "VENDOR", "CUSTOMER", "RIDER", "FINANCE", "", undefined, null]) {
      assert.equal(isOrderingPausedFor(role), true, String(role));
    }
    assert.equal(canBypassOrderingPause(" owner "), true);
  } finally {
    if (before === undefined) delete process.env.NEXT_PUBLIC_ORDERING_PAUSED;
    else process.env.NEXT_PUBLIC_ORDERING_PAUSED = before;
  }
});

test("everyone may pay once ordering reopens", () => {
  const before = process.env.NEXT_PUBLIC_ORDERING_PAUSED;
  process.env.NEXT_PUBLIC_ORDERING_PAUSED = "false";
  try {
    assert.equal(isOrderingPausedFor("CUSTOMER"), false);
    assert.equal(isOrderingPausedFor(undefined), false);
  } finally {
    if (before === undefined) delete process.env.NEXT_PUBLIC_ORDERING_PAUSED;
    else process.env.NEXT_PUBLIC_ORDERING_PAUSED = before;
  }
});
