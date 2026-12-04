import { describe, expect, it } from "vitest";
import { NATIVE_SOL, type Transfer } from "@/lib/poison";
import { personas, wrap, yearWindows, type Signals } from "@/lib/wrapped";
import type { TokenPnl } from "@/lib/xray";

const ME = "Me11111111111111111111111111111111111111Wa11";
const FRIEND = "Fr1end1111111111111111111111111111111111111";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const at = (iso: string) => Date.parse(iso);
const tr = (o: Partial<Transfer>): Transfer => ({ dir: "out", from: ME, to: FRIEND, mint: USDC, symbol: "USDC", amount: 10, at: at("2026-03-01T10:00:00Z"), tx: "x", ...o });
const pnl = (o: Partial<TokenPnl>): TokenPnl => ({ mint: BONK, symbol: "BONK", name: "", realizedUsd: 0, unrealizedUsd: null, avgBuyUsd: 0, avgSellUsd: 0, buyCount: 1, sellCount: 1, boughtAmount: 0, soldAmount: 0, boughtUsd: 0, soldUsd: 0, ...o });

describe("yearWindows", () => {
  it("covers Jan 1 up to a minute before now in 30-day steps", () => {
    const w = yearWindows(2026, at("2026-03-15T12:00:30Z"));
    expect(w.map((x) => new Date(x.from * 1000).toISOString().slice(0, 10))).toEqual(["2026-01-01", "2026-01-31", "2026-03-02"]);
    expect(new Date(w.at(-1)!.to * 1000).toISOString()).toBe("2026-03-15T11:59:00.000Z");
  });
});

describe("wrap", () => {
  const transfers = [
    tr({ at: at("2026-03-01T10:00:00Z") }),
    tr({ at: at("2026-03-02T10:00:00Z"), mint: NATIVE_SOL, symbol: "SOL" }),
    tr({ at: at("2026-03-03T10:00:00Z") }),
    tr({ at: at("2026-07-09T10:00:00Z"), dir: "in", from: FRIEND, to: ME, mint: BONK, symbol: "Bonk", amount: 1e6 }),
    tr({ at: at("2026-07-09T11:00:00Z"), dir: "in", from: FRIEND, to: ME, amount: 0.0001 }), // dust
    tr({ at: at("2025-12-31T23:00:00Z") }), // last year
  ];
  const w = wrap(ME, 2026, transfers, [
    pnl({ symbol: "BONK", realizedUsd: 400, boughtUsd: 1000 }),
    pnl({ mint: "WIF1", symbol: "WIF", realizedUsd: -150, boughtUsd: 500 }),
    pnl({ mint: "JUP1", symbol: "JUP", realizedUsd: 20, boughtUsd: 200 }),
    pnl({ mint: USDC, symbol: "USDC", realizedUsd: 2290, boughtUsd: 1500 }), // stable artefact, not a trade
  ]);
  it("counts the wallet's own activity this year, not dust or last year", () => {
    expect([w.transfers, w.activeDays, w.longestStreak, w.tokensTouched, w.sentTo, w.dust]).toEqual([4, 4, 3, 3, 1, 1]);
    expect(w.months[2]).toBe(3);
    expect(w.busiestMonth).toBe(2);
    expect(w.topTokens[0]).toMatchObject({ symbol: "USDC", count: 2 });
  });
  it("reads trading from P&L, ignoring stablecoin artefacts", () => {
    expect(w.trading).toMatchObject({ tokens: 3, realizedUsd: 270, volumeUsd: 3200, best: { symbol: "BONK", usd: 400 }, worst: { symbol: "WIF", usd: -150 } });
    expect(w.trading.winRate).toBeCloseTo(2 / 3);
  });
  it("picks a persona and says why", () => {
    // 2 of 4 transfers were USDC (the 50% line); 3 closed trades is too few to call a sniper.
    expect(w.persona.id).toBe("stable");
    expect(w.persona.why).toBe("50% of transfers in USDC, USDT, PYUSD or USDS");
    expect(wrap(ME, 2026, [], []).persona.id).toBe("ghost");
  });
  it("works out the time of day in the viewer's time zone", () => {
    // 23:00 UTC is 04:30 the next day in India (UTC+5:30, getTimezoneOffset() = -330).
    const late = Array.from({ length: 30 }, (_, i) => tr({ at: Date.UTC(2026, 2, 2 + i, 23, 0) }));
    expect(wrap(ME, 2026, late, []).signals.nightShare).toBe(0);
    expect(wrap(ME, 2026, late, [], -330).signals.nightShare).toBe(1);
  });
});

const base: Signals = {
  transfers: 40, tokensTouched: 6, activeDays: 20, incoming: 10, dust: 0, lookalikes: 0, pumpTokens: 0, solOut: 10, stableOut: 0,
  stableShare: 0.1, solShare: 0.3, nightShare: 0.1, weekendShare: 0.2, closed: 0, winRate: null, realizedUsd: 0, bought: 0, neverSold: 0,
};
const ids = (o: Partial<Signals>) => personas({ ...base, ...o }).map((p) => p.id);

describe("personas", () => {
  it("falls back to the HODLer only when nothing else fits", () => {
    expect(ids({})).toEqual(["hodler"]);
    expect(ids({ tokensTouched: 31 })).toEqual(["degen"]);
  });
  it("matches each rule at its threshold, most distinctive first", () => {
    expect(ids({ solOut: 5_000 })[0]).toBe("whale");
    expect(ids({ stableOut: 500_000 })[0]).toBe("whale");
    expect(ids({ pumpTokens: 12, tokensTouched: 30 })).toEqual(["trencher", "degen"]);
    expect(ids({ pumpTokens: 12, tokensTouched: 40 })).toEqual(["degen"]); // under 40% pump.fun
    expect(ids({ closed: 5, winRate: 0.6, realizedUsd: 1 })).toEqual(["sniper"]);
    expect(ids({ closed: 5, winRate: 0.2, realizedUsd: -1 })).toEqual(["exit"]);
    expect(ids({ bought: 10, neverSold: 7 })).toEqual(["diamond"]);
    expect(ids({ incoming: 20, dust: 10 })).toEqual(["magnet"]);
    expect(ids({ activeDays: 150 })).toEqual(["chronic"]);
    expect(ids({ nightShare: 0.35 })).toEqual(["owl"]);
    expect(ids({ weekendShare: 0.45 })).toEqual(["weekend"]);
    expect(ids({ stableShare: 0.5 })).toEqual(["stable"]);
    expect(ids({ solShare: 0.7, tokensTouched: 5 })).toEqual(["solmaxi"]);
  });
  it("needs enough data before judging habits", () => {
    expect(ids({ transfers: 29, nightShare: 0.9 })).toEqual(["hodler"]);
    expect(ids({ closed: 4, winRate: 1, realizedUsd: 100 })).toEqual(["hodler"]);
  });
  it("gives the reason with the number", () => {
    expect(personas({ ...base, pumpTokens: 12, tokensTouched: 20 })[0].why).toBe("12 of your 20 tokens were pump.fun launches");
  });
});
