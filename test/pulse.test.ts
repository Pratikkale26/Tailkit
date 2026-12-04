import { describe, expect, it } from "vitest";
import { parseTrending, pickMovers, type MarketCoin } from "@/lib/pulse";

const coin = (id: string, symbol: string, change: number, extra: Partial<MarketCoin> = {}): MarketCoin => ({
  id,
  symbol,
  name: id,
  current_price: 1.5,
  market_cap: 50_000_000,
  total_volume: 2_000_000,
  price_change_percentage_24h_in_currency: change,
  ...extra,
});

describe("pickMovers", () => {
  it("ranks gainers and losers and drops pegged, thin and tiny coins", () => {
    const r = pickMovers([
      coin("jup", "jup", 12),
      coin("bonk", "bonk", -9),
      coin("wif", "wif", 30),
      coin("tether", "usdt", 0.1, { name: "Tether USD" }),
      coin("jito-staked-sol", "jitosol", 5, { name: "Jito Staked SOL" }),
      coin("tiny", "tiny", 400, { market_cap: 1_000_000 }),
      coin("thin", "thin", 300, { total_volume: 10_000 }),
      coin("nochange", "nc", 0, { price_change_percentage_24h_in_currency: null }),
      coin("ray", "ray", -20),
      coin("nvidia-xstock", "nvdax", 8, { name: "NVIDIA xStock" }),
      coin("mstr-ondo", "mstron", -15, { name: "MicroStrategy (Ondo Tokenized Stock)" }),
    ]);
    expect(r.gainers.map((m) => m.id)).toEqual(["wif", "jup"]);
    expect(r.losers.map((m) => m.id)).toEqual(["ray", "bonk"]);
    expect(r.considered).toBe(4);
  });
  it("keeps SOL itself", () => {
    expect(pickMovers([coin("solana", "sol", 3)]).gainers[0].symbol).toBe("SOL");
  });
});

describe("parseTrending", () => {
  it("keeps one row per token, from its highest-ranked pool", () => {
    const pool = (address: string, mint: string) => ({ attributes: { address, name: "x" }, relationships: { base_token: { data: { id: `solana_${mint}` } } } });
    expect(parseTrending({ data: [pool("P1", "A"), pool("P2", "B"), pool("P3", "A")] }).map((r) => r.pool)).toEqual(["P1", "P2"]);
  });
  it("joins included tokens and dexes and reads 24h transactions", () => {
    const rows = parseTrending({
      data: [
        {
          attributes: {
            address: "P1",
            name: "AAA / SOL",
            pool_created_at: "2026-11-01T00:00:00Z",
            reserve_in_usd: "1000",
            volume_usd: { h24: "5000" },
            fdv_usd: "90000",
            price_change_percentage: { m5: "1", h1: "-2", h6: "3", h24: "40" },
            transactions: { h24: { buys: 10, sells: 4, buyers: 8, sellers: 3 } },
          },
          relationships: { base_token: { data: { id: "solana_MINT" } }, dex: { data: { id: "pumpswap" } } },
        },
      ],
      included: [
        { id: "solana_MINT", type: "token", attributes: { symbol: "AAA", name: "Aaa", image_url: "missing.png" } },
        { id: "pumpswap", type: "dex", attributes: { name: "PumpSwap" } },
      ],
    });
    expect(rows[0]).toMatchObject({ pool: "P1", dex: "PumpSwap", volume24h: 5000, change: { h24: 40, h1: -2 }, buys24h: 10, sellers24h: 3, token: { address: "MINT", symbol: "AAA", image: undefined } });
  });
});
