import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { isOrderingPaused } from "@/lib/ordering";

function withSetting(value: string | undefined, run: () => void) {
  const previous = process.env.NEXT_PUBLIC_ORDERING_PAUSED;
  if (value === undefined) delete process.env.NEXT_PUBLIC_ORDERING_PAUSED;
  else process.env.NEXT_PUBLIC_ORDERING_PAUSED = value;
  try {
    run();
  } finally {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_ORDERING_PAUSED;
    else process.env.NEXT_PUBLIC_ORDERING_PAUSED = previous;
  }
}

test("ordering is paused by the owner until reopened", () => {
  withSetting(undefined, () => assert.equal(isOrderingPaused(), true));
  withSetting("false", () => assert.equal(isOrderingPaused(), false));
  withSetting("true", () => assert.equal(isOrderingPaused(), true));
});

test("the order route, checkout and cart all respect the pause", async () => {
  const route = await readFile("src/app/api/payments/ozow/create/route.ts", "utf8");
  assert.match(
    route,
    /if \(isOrderingPaused\(\)\) \{\s*const pauseSession = await auth\(\);\s*if \(isOrderingPausedFor\(pauseSession\?\.user\?\.role\)\) \{\s*return NextResponse\.json\(\{ ok: false, error: ORDERING_PAUSED_MESSAGE \}, \{ status: 503 \}\)/,
  );
  const checkout = await readFile("src/app/checkout/page.tsx", "utf8");
  assert.match(checkout, /const canPlaceOrder = onlineCheckoutAvailable && !orderingPaused;/);
  // The WhatsApp order button is gone (orders are online only), so Checkout is the only way to order.
  const cart = await readFile("src/components/CartDrawer.tsx", "utf8");
  assert.match(
    cart,
    /hasItems && !orderingPaused && shortfall === 0 \? \(\s*<Button asChild[^>]*>\s*<Link href="\/checkout"/,
  );
});
