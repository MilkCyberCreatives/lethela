import test from "node:test";
import assert from "node:assert/strict";
import {
  accuracyNote,
  deviceLocationMessage,
  describeDeviceLocation,
  locateDevice,
} from "../src/lib/device-location";

type Options = PositionOptions | undefined;

function withBrowser(
  getCurrentPosition: (ok: PositionCallback, fail: PositionErrorCallback, o?: Options) => void,
  run: () => Promise<void>,
  permission: PermissionState = "prompt",
) {
  const g = globalThis as Record<string, unknown>;
  const saved = {
    window: g.window,
    navigator: Object.getOwnPropertyDescriptor(globalThis, "navigator"),
  };
  g.window = { isSecureContext: true };
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      geolocation: { getCurrentPosition },
      permissions: { query: async () => ({ state: permission }) },
    },
  });
  return run().finally(() => {
    g.window = saved.window;
    if (saved.navigator) Object.defineProperty(globalThis, "navigator", saved.navigator);
  });
}

const fix = (lat: number, lng: number, accuracy: number) =>
  ({ coords: { latitude: lat, longitude: lng, accuracy } }) as GeolocationPosition;

test("falls back to a quicker fix when the precise one times out", async () => {
  const calls: Options[] = [];
  await withBrowser(
    (ok, fail, o) => {
      calls.push(o);
      if (o?.enableHighAccuracy) fail({ code: 3 } as GeolocationPositionError);
      else ok(fix(-25.96, 28.15, 820));
    },
    async () => {
      const result = await locateDevice();
      assert.equal(result.ok, true);
      assert.equal(calls.length, 2);
      if (result.ok) assert.equal(result.accuracyMeters, 820);
    },
  );
});

test("stops at once when location is blocked", async () => {
  let asked = 0;
  await withBrowser(
    () => {
      asked += 1;
    },
    async () => {
      const result = await locateDevice();
      assert.deepEqual(result, { ok: false, reason: "denied" });
      assert.equal(asked, 0);
    },
    "denied",
  );
  await withBrowser(
    (_ok, fail) => {
      asked += 1;
      fail({ code: 1 } as GeolocationPositionError);
    },
    async () => {
      assert.deepEqual(await locateDevice(), { ok: false, reason: "denied" });
      assert.equal(asked, 1);
    },
  );
});

test("messages explain what to do", () => {
  assert.match(deviceLocationMessage("denied"), /allow Location/);
  assert.match(deviceLocationMessage("timeout"), /GPS/);
  assert.equal(accuracyNote(null), "");
  assert.match(accuracyNote(20), /20 m/);
  assert.match(accuracyNote(2400), /2\.4 km/);
});

test("keeps the coordinates when the area name cannot be found", async () => {
  const savedFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    throw new Error("offline");
  }) as typeof fetch;
  try {
    const inside = await describeDeviceLocation({ lat: -25.9581, lng: 28.1452 });
    assert.equal(inside.named, false);
    assert.equal(inside.inServiceArea, true);
    const away = await describeDeviceLocation({ lat: -33.92, lng: 18.42 });
    assert.equal(away.inServiceArea, false);
  } finally {
    globalThis.fetch = savedFetch;
  }
});
