import { describe, expect, it } from "vitest";
import { COINS, EXCHANGE_IDS, MARKETS, estimate, lookups, routeCoins, isMarket, pickMarket, premium, rank, type Market, type Ticker } from "@/lib/cashout";
import fixture from "./fixtures/cashout-tickers.json";

// Real Coingecko tickers fetched on 7 Dec 2026, including the junk the filter must catch.
const T = fixture as Ticker[];
const NOW = Date.parse("2026-12-07T17:40:00Z");
const pick = (coin: keyof typeof COINS, cur: string, ex: string) => pickMarket(T, COINS[coin].id, cur, ex, NOW);

describe("pickMarket", () => {
  it("keeps healthy local markets", () => {
    const m = pick("usdt", "inr", "wazirx");
    expect(isMarket(m) && m.price).toBe(102.44);
    expect(isMarket(pick("usdt", "ngn", "luno"))).toBe(true);
    expect(isMarket(pick("usdt", "eur", "kraken"))).toBe(true);
  });
  it("rejects the junk Coingecko returns, with a reason", () => {
    expect(pick("usdt", "inr", "coindcx")).toMatchObject({ reason: expect.stringMatching(/spread -800/) }); // -800% spread, $14 depth
    expect(pick("usdt", "idr", "indodax")).toMatchObject({ reason: "no order-book data" }); // null spread
    expect(pick("usdt", "brl", "bitso")).toMatchObject({ reason: expect.stringMatching(/stale/) }); // last trade 6 days ago
    expect(pick("sol", "ngn", "luno")).toMatchObject({ reason: expect.stringMatching(/anomaly/) }); // 6% spread, no depth, flagged by Coingecko
    expect(pick("sol", "inr", "wazirx")).toMatchObject({ reason: expect.stringMatching(/anomaly/) }); // $180 of depth, flagged by Coingecko
    expect(pickMarket([{ ...T.find((x) => x.market?.identifier === "wazirx" && x.base === "SOL")!, is_anomaly: false }], "solana", "inr", "wazirx", NOW)).toMatchObject({ reason: expect.stringMatching(/almost no buyers/) });
  });
  it("returns null when the exchange doesn't list the pair", () => {
    expect(pick("usdc", "eur", "kraken")).toBeNull();
  });
  it("drops a price with no trade for six hours", () => {
    expect(pickMarket(T, "tether", "inr", "wazirx", Date.parse("2026-12-08T00:00:00Z"))).toMatchObject({ reason: "no trade in the last 6 hours" });
  });
});

const market = (o: Partial<Market> = {}): Market => ({ exchange: "x", exchangeName: "X", price: 100, spreadPct: 1, depthUsd: 10_000, tradedAt: NOW, ...o });

describe("estimate and rank", () => {
  it("takes half the spread off the last price, and measures size against depth", () => {
    const r = estimate("usdt", 1_000, market(), 1);
    expect(r.receive).toBeCloseTo(99_500, 6);
    expect(r.depthUse).toBeCloseTo(0.1, 6);
  });
  it("names a winner only when the gap is worth more than fees", () => {
    const a = estimate("usdt", 1_000, market({ exchange: "a", price: 100 }), 1);
    const b = estimate("usdt", 1_000, market({ exchange: "b", price: 100.2 }), 1);
    const c = estimate("usdt", 1_000, market({ exchange: "c", price: 103 }), 1);
    expect(rank([a, b]).clearWinner).toBe(false);
    const r = rank([a, b, c]);
    expect(r.clearWinner).toBe(true);
    expect(r.routes.map((x) => x.market.exchange)).toEqual(["c", "b", "a"]);
  });
  it("measures the local premium against the official rate", () => {
    expect(premium(102.44, 92.7)).toBeCloseTo(0.105, 3);
  });
});

describe("market list", () => {
  it("only names exchanges the proxy allows", () => {
    expect(EXCHANGE_IDS.every((e) => /^[a-z_]+$/.test(e))).toBe(true);
    expect(Object.keys(MARKETS).every((c) => /^[a-z]{3}$/.test(c))).toBe(true);
  });
  it("looks up only the pairs an exchange lists", () => {
    expect(lookups("inr", ["usdc", "usdt"])).toEqual([
      { exchange: "wazirx", coin: "usdc" },
      { exchange: "wazirx", coin: "usdt" },
      { exchange: "coindcx", coin: "usdc" },
      { exchange: "coindcx", coin: "usdt" },
    ]);
    expect(lookups("myr", ["usdc"])).toEqual([]);
    expect(lookups("xyz", ["usdc"])).toEqual([]);
    expect(routeCoins("sol")).toEqual(["sol", "usdc", "usdt"]);
  });
});
