import { num } from "./cg";

export type TrendWindow = "m5" | "h1" | "h6" | "h24";

export type TrendingRow = {
  pool: string;
  name: string;
  dex: string;
  createdAt: string;
  reserveUsd: number;
  volume24h: number;
  fdvUsd: number;
  change: Record<TrendWindow, number>;
  buys24h: number;
  sells24h: number;
  buyers24h: number;
  sellers24h: number;
  token: { address: string; symbol: string; name: string; image?: string };
};

type JsonApi = {
  data: { attributes: Record<string, unknown>; relationships: Record<string, { data: { id: string } | null } | undefined> }[];
  included?: { id: string; type: string; attributes: Record<string, unknown> }[];
};

/** Turns Coingecko's trending_pools response (with base_token and dex included) into flat rows, one per token (its top-ranked pool). */
export function parseTrending(r: JsonApi): TrendingRow[] {
  const inc = new Map((r.included ?? []).map((i) => [i.id, i.attributes]));
  const seen = new Set<string>();
  return r.data.filter((p) => {
    const id = p.relationships.base_token?.data?.id ?? String(p.attributes.address);
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  }).map((p) => {
    const a = p.attributes;
    const baseId = p.relationships.base_token?.data?.id ?? "";
    const t = inc.get(baseId) ?? {};
    const pc = (a.price_change_percentage ?? {}) as Record<string, unknown>;
    const tx = ((a.transactions ?? {}) as Record<string, Record<string, unknown>>).h24 ?? {};
    const img = t.image_url as string | undefined;
    const dexId = p.relationships.dex?.data?.id ?? "";
    return {
      pool: String(a.address),
      name: String(a.name),
      dex: String(inc.get(dexId)?.name ?? dexId),
      createdAt: String(a.pool_created_at ?? ""),
      reserveUsd: num(a.reserve_in_usd),
      volume24h: num((a.volume_usd as Record<string, unknown>)?.h24),
      fdvUsd: num(a.fdv_usd),
      change: { m5: num(pc.m5), h1: num(pc.h1), h6: num(pc.h6), h24: num(pc.h24) },
      buys24h: num(tx.buys),
      sells24h: num(tx.sells),
      buyers24h: num(tx.buyers),
      sellers24h: num(tx.sellers),
      token: { address: baseId.replace(/^solana_/, ""), symbol: String(t.symbol ?? "?"), name: String(t.name ?? ""), image: img && img !== "missing.png" ? img : undefined },
    };
  });
}

export type MarketCoin = {
  id: string;
  symbol: string;
  name: string;
  image?: string;
  current_price: number | null;
  market_cap: number | null;
  total_volume: number | null;
  price_change_percentage_24h_in_currency?: number | null;
  price_change_percentage_7d_in_currency?: number | null;
};

export type Mover = { id: string; symbol: string; name: string; image?: string; price: number; marketCap: number; volume: number; change24h: number; change7d: number | null };

/** Pegged, wrapped and tokenized-stock assets track something off Solana, so they're not "movers". */
function isPegged(c: MarketCoin) {
  const s = c.symbol.toLowerCase();
  const n = c.name.toLowerCase();
  if (/usd|eur|stable/.test(s) || /usd|stable|staked|wrapped|bridged|xstock|tokenized/.test(n)) return true;
  if (/sol$/.test(s) && s !== "sol") return true; // liquid staking tokens: jitosol, msol, ...
  return false;
}

/**
 * Biggest 24h gainers and losers among Solana ecosystem coins with a real market:
 * at least `minCap` market cap and `minVolume` traded, pegged assets removed.
 */
export function pickMovers(coins: MarketCoin[], opts: { minCap?: number; minVolume?: number; count?: number } = {}) {
  const { minCap = 10_000_000, minVolume = 500_000, count = 8 } = opts;
  const pool: Mover[] = coins
    .filter((c) => (c.market_cap ?? 0) >= minCap && (c.total_volume ?? 0) >= minVolume && c.price_change_percentage_24h_in_currency != null && !isPegged(c))
    .map((c) => ({
      id: c.id,
      symbol: c.symbol.toUpperCase(),
      name: c.name,
      image: c.image,
      price: c.current_price ?? 0,
      marketCap: c.market_cap ?? 0,
      volume: c.total_volume ?? 0,
      change24h: c.price_change_percentage_24h_in_currency as number,
      change7d: c.price_change_percentage_7d_in_currency ?? null,
    }));
  const sorted = [...pool].sort((a, b) => b.change24h - a.change24h);
  return {
    gainers: sorted.filter((m) => m.change24h > 0).slice(0, count),
    losers: sorted.filter((m) => m.change24h < 0).reverse().slice(0, count),
    considered: pool.length,
  };
}
