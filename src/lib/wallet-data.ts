import { cg, num } from "./cg";
import type { Pricing } from "./cleanup";

export type Holding = {
  mint: string;
  symbol: string;
  name: string;
  native: boolean;
  balance: number;
  priceUsd: number | null;
  valueUsd: number | null;
  change24h: number | null;
  reserveUsd: number | null;
  coingeckoId?: string;
};

type BalancesResp = {
  data: {
    attributes: {
      total_value_usd: string;
      total_holdings: number;
      balances: Record<string, unknown>[];
    };
  };
};

const nullableNum = (v: unknown) => (v == null || v === "" ? null : num(v));

/** All Solana holdings of a wallet, most valuable first, up to `maxPages` × 100 tokens. */
export async function getHoldings(address: string, maxPages = 10): Promise<{ holdings: Holding[]; totalUsd: number; totalHoldings: number; truncated: boolean }> {
  const holdings: Holding[] = [];
  let total = 0;
  let totalHoldings = 0;
  for (let page = 1; page <= maxPages; page++) {
    const r = await cg<BalancesResp>(`onchain/wallets/${address}/balances`, { networks: "solana", per_page: 100, page, sort: "value_usd_desc" });
    const a = r.data.attributes;
    if (page === 1) {
      total = num(a.total_value_usd);
      totalHoldings = a.total_holdings;
    }
    for (const b of a.balances) {
      holdings.push({
        mint: String(b.address),
        symbol: String(b.symbol ?? "?"),
        name: String(b.name ?? "Unknown"),
        native: b.token_type === "native",
        balance: b.balance != null ? num(b.balance) : num(b.balance_raw) / 10 ** num(b.decimals),
        priceUsd: nullableNum(b.price_usd),
        valueUsd: nullableNum(b.value_usd),
        change24h: nullableNum(b.h24_price_change_percentage),
        reserveUsd: nullableNum(b.total_reserve_in_usd),
        coingeckoId: (b.coingecko_coin_id as string) || undefined,
      });
    }
    if (a.balances.length < 100 || holdings.length >= totalHoldings) break;
  }
  return { holdings, totalUsd: total, totalHoldings, truncated: holdings.length < totalHoldings };
}

export function pricingMap(holdings: Holding[]): Map<string, Pricing> {
  const m = new Map<string, Pricing>();
  for (const h of holdings) {
    if (h.native) continue;
    m.set(h.mint, { symbol: h.symbol, name: h.name, priceUsd: h.priceUsd, valueUsd: h.valueUsd, reserveUsd: h.reserveUsd });
  }
  return m;
}
