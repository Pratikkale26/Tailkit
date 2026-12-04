import { describe, expect, it } from "vitest";
import { NATIVE_SOL, type Transfer } from "@/lib/poison";
import { persona, wrap, yearWindows } from "@/lib/wrapped";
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
  it("picks a persona", () => {
    expect(w.persona.id).toBe("sniper");
    expect(wrap(ME, 2026, [], []).persona.id).toBe("ghost");
    const base = { ...w, tokensTouched: 45 };
    expect(persona(base, 0).id).toBe("degen");
  });
});
