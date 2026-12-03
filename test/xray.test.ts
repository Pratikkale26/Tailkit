import { describe, expect, it } from "vitest";
import { buildLossRows, type TokenPnl } from "@/lib/xray";
import type { Holding } from "@/lib/wallet-data";

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const h = (mint: string, balance: number, valueUsd: number): Holding => ({ mint, symbol: mint.slice(0, 4), name: "", native: false, balance, priceUsd: valueUsd / balance, valueUsd, change24h: 0, reserveUsd: 50_000 });
const p = (mint: string, avgBuyUsd: number): TokenPnl => ({ mint, symbol: "", name: "", realizedUsd: 0, unrealizedUsd: null, avgBuyUsd, avgSellUsd: 0, buyCount: 1, sellCount: 0, boughtAmount: 1, soldAmount: 0, boughtUsd: 1, soldUsd: 0 });

describe("buildLossRows", () => {
  it("cost basis is average buy price × balance, loss is value minus basis", () => {
    const [r] = buildLossRows([h("MEME", 1000, 20)], [p("MEME", 0.05)]);
    expect(r.costBasisUsd).toBeCloseTo(50, 10);
    expect(r.unrealizedUsd).toBeCloseTo(-30, 10);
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
