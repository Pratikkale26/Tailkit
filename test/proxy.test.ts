import { describe, expect, it } from "vitest";
import { routeTtl } from "@/lib/cg-server";

const A = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";

describe("Coingecko proxy allowlist", () => {
  it("allows the endpoints the tools use", () => {
    for (const p of [
      "simple/price",
      "exchange_rates",
      "coins/solana/market_chart/range",
      `onchain/networks/solana/tokens/${A}`,
      `onchain/networks/solana/tokens/${A}/info`,
      `onchain/networks/solana/tokens/multi/${A},${A}`,
      `onchain/networks/solana/pools/${A}/ohlcv/day`,
      `onchain/wallets/${A}/pnl`,
      `onchain/networks/solana/wallets/${A}/transfers`,
      "onchain/pools/megafilter",
      "rwas/markets",
      "rwas/nvidia-xstock/market_chart",
      "onchain/networks/solana/trending_pools",
      "global",
      "nfts/list",
      "nfts/markets",
      "nfts/mad-lads",
    ])
      expect(routeTtl(p), p).not.toBeNull();
  });
  it("refuses everything else, including traversal and other networks", () => {
    for (const p of ["key", "coins/list", "../secret", `onchain/networks/eth/tokens/${A}`, `onchain/networks/solana/tokens/${A}/../../x`, "coins/bitcoin/history", "onchain/networks/eth/trending_pools", "nfts/mad-lads/../../key", "nfts/ethereum/contract/0xabc", `onchain/networks/eth/wallets/${A}/transfers`, `onchain/networks/solana/tokens/multi/${Array(51).fill(A).join(",")}`])
      expect(routeTtl(p), p).toBeNull();
  });
});
