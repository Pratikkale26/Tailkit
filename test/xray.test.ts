import { describe, expect, it } from "vitest";
import { buildLossRows, type TokenPnl } from "@/lib/xray";
import type { Holding } from "@/lib/wallet-data";

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const h = (mint: string, balance: number, valueUsd: number): Holding => ({ mint, symbol: mint.slice(0, 4), name: "", native: false, balance, priceUsd: valueUsd / balance, valueUsd, change24h: 0, reserveUsd: 50_000 });
const p = (mint: string, avgBuyUsd: number, o: Partial<TokenPnl> = {}): TokenPnl => ({ mint, symbol: "", name: "", realizedUsd: 0, unrealizedUsd: null, avgBuyUsd, avgSellUsd: 0, buyCount: 1, sellCount: 0, boughtAmount: 1e12, soldAmount: 0, boughtUsd: 1, soldUsd: 0, ...o });

describe("buildLossRows", () => {
  it("cost basis is average buy price × balance, loss is value minus basis", () => {
    const [r] = buildLossRows([h("MEME", 1000, 20)], [p("MEME", 0.05)]);
    expect(r.costBasisUsd).toBeCloseTo(50, 10);
    expect(r.unrealizedUsd).toBeCloseTo(-30, 10);
  });
  it("only counts tokens that were bought: an airdrop on top isn't priced as a purchase", () => {
    // Bought 1,000 at $0.05, then 9,000 more arrived for free; all 10,000 are worth $0.01 now.
    const [r] = buildLossRows([h("MEME", 10_000, 100)], [p("MEME", 0.05, { boughtAmount: 1_000 })]);
    expect(r.amount).toBe(1_000);
    expect(r.uncostedAmount).toBe(9_000);
    expect(r.costBasisUsd).toBeCloseTo(50, 10);
    expect(r.valueUsd).toBeCloseTo(10, 10);
    expect(r.unrealizedUsd).toBeCloseTo(-40, 10);
  });
  it("subtracts what was sold, and drops a position whose bought tokens are all gone", () => {
    const [r] = buildLossRows([h("A", 500, 5)], [p("A", 0.1, { boughtAmount: 1_000, soldAmount: 700 })]);
    expect(r.amount).toBe(300);
    expect(r.costBasisUsd).toBeCloseTo(30, 10);
    expect(buildLossRows([h("B", 500, 5)], [p("B", 0.1, { boughtAmount: 1_000, soldAmount: 1_000 })])).toEqual([]);
  });
  it("leaves cost basis unknown when there's no buy history", () => {
    const [r] = buildLossRows([h("GIFT", 10, 5)], []);
    expect(r.costBasisUsd).toBeNull();
    expect(r.unrealizedUsd).toBeNull();
  });
  it("skips stablecoins: a $0.996 USDC print isn't a tax loss", () => {
    expect(buildLossRows([h(USDC, 142.27, 141.72)], [p(USDC, 1.0006)])).toEqual([]);
  });
  it("sorts the biggest loss first", () => {
    const rows = buildLossRows([h("A", 1, 9), h("B", 1, 1)], [p("A", 10), p("B", 50)]);
    expect(rows.map((r) => r.mint)).toEqual(["B", "A"]);
  });
});
