import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { rankByTrend } from "../src/lib/trend-rank";

const drinks = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }, { id: "e" }];

test("drinks with more recent sales come first", () => {
  const sold = new Map([
    ["c", 9],
    ["a", 4],
  ]);
  const ranked = rankByTrend(drinks, sold, new Date("2026-12-21T10:00:00Z")).map((d) => d.id);
  assert.deepEqual(ranked.slice(0, 2), ["c", "a"]);
  assert.equal(ranked.length, drinks.length);
});

test("ties are shuffled the same way within an hour and differently across hours", () => {
  const sold = new Map<string, number>();
  const atTen = rankByTrend(drinks, sold, new Date("2026-12-21T10:05:00Z")).map((d) => d.id);
  const laterAtTen = rankByTrend(drinks, sold, new Date("2026-12-21T10:55:00Z")).map((d) => d.id);
  assert.deepEqual(atTen, laterAtTen);
  const orders = new Set(
    Array.from({ length: 12 }, (_, hour) =>
      rankByTrend(drinks, sold, new Date(Date.UTC(2026, 11, 21, hour)))
        .map((d) => d.id)
        .join(""),
    ),
  );
  assert.ok(orders.size > 1);
});

test("trending drinks are only sent after the 18+ confirmation", () => {
  const route = fs.readFileSync("src/app/api/liquor/trending/route.ts", "utf8");
  assert.match(route, /req\.cookies\.get\("age_verified"\)\?\.value !== "1"/);
  assert.match(route, /status: 403/);
  const slider = fs.readFileSync("src/components/feed/TrendingLiquorSlider.tsx", "utf8");
  assert.match(slider, /fetch\("\/api\/liquor\/trending"/);
  const home = fs.readFileSync("src/app/page.tsx", "utf8");
  assert.doesNotMatch(home, /getTrendingLiquorProducts/);
});
