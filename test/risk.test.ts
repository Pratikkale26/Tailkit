import { describe, expect, it } from "vitest";
import { runChecks, verdict } from "@/lib/risk";
import { credibleLiquidity, isSuspiciousPool, mainPool, type Pool, type TokenInfo } from "@/lib/onchain";

const NOW = Date.parse("2026-12-01T00:00:00Z");
const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString();
const pool = (o: Partial<Pool> = {}): Pool => ({
  address: "P",
  name: "TKN / SOL",
  dex: "raydium",
  createdAt: daysAgo(200),
  reserveUsd: 500_000,
  volume24h: 200_000,
  priceUsd: 1,
  baseIsToken: true,
  buys24h: 300,
  sells24h: 250,
  buyers24h: 100,
  sellers24h: 90,
  change24h: 0,
  ...o,
});
const info = (o: Partial<TokenInfo> = {}): TokenInfo => ({
  gtScore: 80,
  gtScoreDetails: {},
  gtVerified: false,
  holderCount: 10_000,
  distribution: { top10: 20, r11_20: 5, r21_40: 5, rest: 70 },
  mintAuthority: "no",
  freezeAuthority: "no",
  honeypot: "unknown",
  developerHoldingPct: 0,
  websites: [],
  categories: [],
  ...o,
});

describe("isSuspiciousPool", () => {
  it("accepts normal pools", () => {
    expect(isSuspiciousPool(pool(), NOW)).toBe(false);
    expect(isSuspiciousPool(pool({ reserveUsd: 900_000, volume24h: 0 }), NOW)).toBe(false); // small pools are never flagged
  });
  it("flags a young $2B pool with almost no trading (the real scam pattern)", () => {
    expect(isSuspiciousPool(pool({ reserveUsd: 2e9, volume24h: 40_000, createdAt: daysAgo(1) }), NOW)).toBe(true);
  });
  it("flags any giant pool whose reserve is >1000× its daily volume", () => {
    expect(isSuspiciousPool(pool({ reserveUsd: 5e9, volume24h: 1_000, createdAt: daysAgo(400) }), NOW)).toBe(true);
  });
  it("credibleLiquidity and mainPool skip overstated pools", () => {
    const fake = pool({ address: "F", reserveUsd: 2e9, volume24h: 10_000, createdAt: daysAgo(1) });
    const real = pool({ address: "R" });
    expect(credibleLiquidity([fake, real])).toBe(500_000);
    expect(mainPool([fake, real])?.address).toBe("R");
  });
});

describe("runChecks + verdict", () => {
  it("a healthy token is low risk", () => {
    const v = verdict(runChecks({ info: info(), pools: [pool()], exit: { sizeUsd: 500, ok: true, receivedUsd: 499, loss: 0.002 }, now: NOW }));
    expect(v.level).toBe("low");
  });
  it("an active mint authority is high risk on its own", () => {
    const v = verdict(runChecks({ info: info({ mintAuthority: "yes" }), pools: [pool()], now: NOW }));
    expect(v.level).toBe("high");
    expect(v.reasons[0].id).toBe("mint");
  });
  it("no sell route is high risk", () => {
    const c = runChecks({ info: info(), pools: [pool()], exit: { sizeUsd: 500, ok: false, error: "No routes found" }, now: NOW });
    expect(c.find((x) => x.id === "exit")?.status).toBe("fail");
    expect(verdict(c).level).toBe("high");
  });
  it("grades the exit by measured loss", () => {
    const at = (loss: number) => runChecks({ exit: { sizeUsd: 500, ok: true, receivedUsd: 500 * (1 - loss), loss }, now: NOW }).find((x) => x.id === "exit")!.status;
    expect(at(0.01)).toBe("pass");
    expect(at(0.05)).toBe("warn");
    expect(at(0.2)).toBe("fail");
  });
  it("doesn't call a quote above the listed price a loss", () => {
    const c = runChecks({ exit: { sizeUsd: 500, ok: true, receivedUsd: 505, loss: -0.01 }, now: NOW }).find((x) => x.id === "exit")!;
    expect(c.status).toBe("pass");
    expect(c.detail).toMatch(/at or above the listed price/);
  });
  it("buys with zero sells is flagged as a likely honeypot", () => {
    const c = runChecks({ pools: [pool({ buys24h: 150, sells24h: 0 })], now: NOW });
    expect(c.find((x) => x.id === "pressure")?.status).toBe("fail");
  });
  it("uses the measured $10k quote instead of reported reserves when pools are overstated", () => {
    const fake = pool({ reserveUsd: 2e9, volume24h: 40_000, createdAt: daysAgo(1) });
    const c = runChecks({ pools: [fake], depth: { sizeUsd: 10_000, ok: true, receivedUsd: 9_770, loss: 0.023 }, now: NOW });
    expect(c.find((x) => x.id === "fake-liquidity")?.status).toBe("warn");
    const liq = c.find((x) => x.id === "liquidity")!;
    expect(liq.label).toBe("Real depth confirmed");
    expect(liq.detail).toMatch(/Measured/);
  });
});
