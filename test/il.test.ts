import { describe, expect, it } from "vitest";
import { feeFromName, ilFullRange, position } from "@/lib/il";

describe("ilFullRange", () => {
  it("is zero when the price doesn't move", () => expect(ilFullRange(1)).toBe(0));
  it("matches the textbook values", () => {
    expect(ilFullRange(2)).toBeCloseTo(-0.05719, 5); // 2x  → −5.72%
    expect(ilFullRange(4)).toBeCloseTo(-0.2, 10); //   4x  → −20%
    expect(ilFullRange(0.25)).toBeCloseTo(-0.2, 10); // ¼x → −20% (symmetric)
  });
  it("ignores nonsense input", () => {
    expect(ilFullRange(0)).toBe(0);
    expect(ilFullRange(-1)).toBe(0);
    expect(ilFullRange(NaN)).toBe(0);
  });
});

describe("position (full range)", () => {
  it("agrees with the closed-form IL", () => {
    for (const r of [0.1, 0.5, 1.5, 3, 10]) expect(position(100, 100 * r, 1000).il).toBeCloseTo(ilFullRange(r), 10);
  });
  it("starts with half the deposit in each token", () => {
    const p = position(150, 150, 1000);
    expect(p.entry.x * 150).toBeCloseTo(500, 10);
    expect(p.entry.y).toBeCloseTo(500, 10);
    expect(p.lpValue).toBeCloseTo(1000, 10);
  });
});

describe("position (concentrated)", () => {
  const range = { pa: 80, pb: 125 };
  it("is worth the deposit at entry", () => expect(position(100, 100, 1000, range).lpValue).toBeCloseTo(1000, 8));
  it("loses more than full range for the same move", () => {
    const cl = position(100, 120, 1000, range).il;
    expect(cl).toBeLessThan(ilFullRange(1.2));
    expect(cl).toBeLessThan(0);
  });
  it("is entirely the base token below the range and entirely quote above it", () => {
    const below = position(100, 50, 1000, range);
    expect(below.now.y).toBe(0);
    expect(below.inRange).toBe(false);
    const above = position(100, 200, 1000, range);
    expect(above.now.x).toBe(0);
    expect(above.inRange).toBe(false);
  });
  it("conserves liquidity: amounts at a price inside the range follow x·√p·√pb/(√pb−√p)", () => {
    const p = position(100, 110, 1000, range);
    const L = p.now.y / (Math.sqrt(110) - Math.sqrt(80));
    expect(p.now.x).toBeCloseTo(L * (1 / Math.sqrt(110) - 1 / Math.sqrt(125)), 8);
  });
});

describe("feeFromName", () => {
  it("reads the tier from a pool name", () => {
    expect(feeFromName("SOL / USDC 0.04%")).toBe(0.04);
    expect(feeFromName("BONK / SOL 1%")).toBe(1);
    expect(feeFromName("WIF / SOL")).toBeNull();
  });
});
