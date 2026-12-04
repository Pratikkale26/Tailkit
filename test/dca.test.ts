import { describe, expect, it } from "vitest";
import { dca, schedule } from "@/lib/dca";

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 0, 31);

describe("schedule", () => {
  it("steps weekly", () => {
    expect(schedule(T0, T0 + 20 * DAY, "weekly")).toEqual([T0, T0 + 7 * DAY, T0 + 14 * DAY]);
  });
  it("keeps the same day each month, clamped to short months", () => {
    expect(schedule(T0, Date.UTC(2026, 3, 30), "monthly").map((t) => new Date(t).toISOString().slice(0, 10))).toEqual(["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"]);
  });
});

describe("dca", () => {
  // Price 1 for a week, then 2 for a week, then back to 1.
  const pts = Array.from({ length: 21 }, (_, d) => ({ t: T0 + d * DAY, p: d < 7 ? 1 : d < 14 ? 2 : 1 }));

  it("buys more units when the price is low and averages the cost", () => {
    const r = dca(pts, T0, T0 + 20 * DAY, 100, "weekly")!;
    expect(r.buys.map((b) => b.units)).toEqual([100, 50, 100]);
    expect(r.invested).toBe(300);
    expect(r.units).toBe(250);
    expect(r.avgPrice).toBeCloseTo(1.2);
    expect(r.value).toBe(250);
  });
  it("tracks the running total put in alongside the value", () => {
    const r = dca(pts, T0, T0 + 20 * DAY, 100, "weekly")!;
    expect(r.path[0]).toEqual({ t: T0, v: 100, invested: 100 });
    expect(r.path[7]).toEqual({ t: T0 + 7 * DAY, v: 300, invested: 200 });
    expect(r.path.at(-1)).toEqual({ t: T0 + 20 * DAY, v: 250, invested: 300 });
  });
  it("starts at the first price when the plan begins before the token existed", () => {
    const r = dca(pts.slice(10), T0, T0 + 20 * DAY, 100, "weekly")!;
    expect(r.buys[0].t).toBe(T0 + 10 * DAY);
  });
  it("returns null with no prices or no amount", () => {
    expect(dca([], T0, T0 + DAY, 100, "weekly")).toBeNull();
    expect(dca(pts, T0, T0 + DAY, 0, "weekly")).toBeNull();
  });
});
