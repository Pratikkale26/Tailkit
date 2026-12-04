import { describe, expect, it } from "vitest";
import { parseTrades, summarizeFlow } from "@/lib/flow";

const M = "MINT";
const trade = (o: Record<string, unknown>) => ({
  attributes: { block_timestamp: "2026-12-04T00:00:00Z", tx_hash: "t", pool_dex: "orca", is_anomalous: false, from_token_amount: "5", to_token_amount: "100", ...o },
});

describe("parseTrades", () => {
  it("reads direction from which side of the swap the token is on, not the pool's kind", () => {
    const t = parseTrades(
      {
        data: [
          trade({ kind: "sell", from_token_address: "SOL", to_token_address: M, volume_in_usd: "500", tx_from_address: "A" }),
          trade({ kind: "buy", from_token_address: M, to_token_address: "USDC", volume_in_usd: "200", tx_from_address: "B" }),
          trade({ from_token_address: "X", to_token_address: "Y", volume_in_usd: "9", tx_from_address: "C" }),
          trade({ from_token_address: "SOL", to_token_address: M, volume_in_usd: "1e9", is_anomalous: true }),
        ],
      },
      M,
    );
    expect(t.map((x) => [x.wallet, x.side, x.usd, x.amount])).toEqual([
      ["A", "buy", 500, 100],
      ["B", "sell", 200, 5],
    ]);
  });
});

describe("parseTrades merges multi-hop swaps", () => {
  const leg = (o: Record<string, unknown>) => trade({ tx_from_address: "W", ...o });
  it("drops a fill logged twice, a pass-through route and an arbitrage loop", () => {
    const t = parseTrades(
      {
        data: [
          // the same fill twice
          leg({ tx_hash: "dup", from_token_address: "USDC", to_token_address: M, from_token_amount: "1500", to_token_amount: "700", volume_in_usd: "1500" }),
          leg({ tx_hash: "dup", from_token_address: "USDC", to_token_address: M, from_token_amount: "1500", to_token_amount: "700", volume_in_usd: "1500" }),
          // SOL -> MINT -> OTHER: MINT only passed through
          leg({ tx_hash: "hop", from_token_address: "SOL", to_token_address: M, from_token_amount: "21", to_token_amount: "678", volume_in_usd: "1398" }),
          leg({ tx_hash: "hop", from_token_address: M, to_token_address: "OTHER", from_token_amount: "678", to_token_amount: "69", volume_in_usd: "1398" }),
          // sell then buy back the same amount
          leg({ tx_hash: "arb", from_token_address: M, to_token_address: "USDC", from_token_amount: "675", to_token_amount: "1374", volume_in_usd: "1362" }),
          leg({ tx_hash: "arb", from_token_address: "USDC", to_token_address: M, from_token_amount: "1373", to_token_amount: "675", volume_in_usd: "1374" }),
        ],
      },
      M,
    );
    expect(t.map((x) => [x.tx, x.side, x.usd, x.amount])).toEqual([["dup", "buy", 1500, 700]]);
  });
  it("keeps the net of a split buy", () => {
    const t = parseTrades(
      {
        data: [
          leg({ tx_hash: "s", from_token_address: "USDC", to_token_address: M, to_token_amount: "300", volume_in_usd: "600" }),
          leg({ tx_hash: "s", from_token_address: "SOL", to_token_address: M, to_token_amount: "200", volume_in_usd: "400" }),
        ],
      },
      M,
    );
    expect(t.map((x) => [x.side, x.usd, x.amount])).toEqual([["buy", 1000, 500]]);
  });
});

describe("summarizeFlow", () => {
  it("nets each wallet and splits volume by trade size", () => {
    const at = 1_000;
    const s = summarizeFlow([
      { wallet: "A", side: "buy", usd: 12_000, amount: 1, at, tx: "1", dex: "" },
      { wallet: "A", side: "sell", usd: 2_000, amount: 1, at: at + 5, tx: "2", dex: "" },
      { wallet: "B", side: "sell", usd: 500, amount: 1, at: at + 9, tx: "3", dex: "" },
      { wallet: "C", side: "buy", usd: 1_000, amount: 1, at: at + 1, tx: "4", dex: "" },
    ]);
    expect([s.bought, s.sold, s.net, s.buyers, s.sellers]).toEqual([13_000, 2_500, 10_500, 2, 2]);
    expect(s.accumulators.map((w) => [w.wallet, w.net])).toEqual([
      ["A", 10_000],
      ["C", 1_000],
    ]);
    expect(s.distributors.map((w) => w.wallet)).toEqual(["B"]);
    expect(s.buckets.map((b) => [b.id, b.bought, b.sold])).toEqual([
      ["small", 0, 500],
      ["mid", 1_000, 2_000],
      ["whale", 12_000, 0],
    ]);
    expect([s.from, s.to, s.biggest[0].usd]).toEqual([at, at + 9, 12_000]);
  });
  it("handles no trades", () => {
    const s = summarizeFlow([]);
    expect([s.net, s.from, s.accumulators.length]).toEqual([0, null, 0]);
  });
});
