import { cg, num } from "./cg";

// Thin typed wrappers over Coingecko onchain endpoints (Solana network).

type JsonApi<A> = { data: { id: string; type: string; attributes: A; relationships?: Record<string, { data: { id: string } | null }> } };
type JsonApiList<A> = {
  data: { id: string; type: string; attributes: A; relationships?: Record<string, { data: { id: string } | null }> }[];
  included?: { id: string; type: string; attributes: Record<string, unknown> }[];
};

export type TokenSummary = {
  address: string;
  name: string;
  symbol: string;
  decimals: number;
  image?: string;
  coingeckoId?: string;
  priceUsd: number;
  fdvUsd: number;
  marketCapUsd: number;
  liquidityUsd: number;
  volume24h: number;
  supply: number;
};

export async function getToken(address: string): Promise<TokenSummary> {
  const r = await cg<JsonApi<Record<string, unknown>>>(`onchain/networks/solana/tokens/${address}`);
  const a = r.data.attributes;
  const img = a.image_url as string | undefined;
  return {
    address,
    name: String(a.name ?? "Unknown"),
    symbol: String(a.symbol ?? "?"),
    decimals: num(a.decimals),
    image: img && img !== "missing.png" ? img : undefined,
    coingeckoId: (a.coingecko_coin_id as string) || undefined,
    priceUsd: num(a.price_usd),
    fdvUsd: num(a.fdv_usd),
    marketCapUsd: num(a.market_cap_usd),
    liquidityUsd: num(a.total_reserve_in_usd),
    volume24h: num((a.volume_usd as Record<string, unknown>)?.h24),
    supply: num(a.normalized_total_supply),
  };
}

export type TokenMeta = { address: string; name: string; symbol: string; decimals: number; image?: string; priceUsd: number | null; liquidityUsd: number | null; volume24h: number | null };

/** Name, symbol, logo, price and liquidity for many tokens, 50 per request. */
export async function getTokensMeta(addresses: string[], maxBatches = 20): Promise<Map<string, TokenMeta>> {
  const out = new Map<string, TokenMeta>();
  const unique = [...new Set(addresses)];
  const batches: string[][] = [];
  for (let i = 0; i < unique.length && batches.length < maxBatches; i += 50) batches.push(unique.slice(i, i + 50));
  const results = await Promise.allSettled(batches.map((b) => cg<JsonApiList<Record<string, unknown>>>(`onchain/networks/solana/tokens/multi/${b.join(",")}`)));
  for (const r of results) {
    if (r.status !== "fulfilled") continue;
    for (const t of r.value.data) {
      const a = t.attributes;
      const img = a.image_url as string | undefined;
      out.set(String(a.address), {
        address: String(a.address),
        name: String(a.name ?? "Unknown"),
        symbol: String(a.symbol ?? "?"),
        decimals: num(a.decimals),
        image: img && img !== "missing.png" ? img : undefined,
        priceUsd: a.price_usd == null ? null : num(a.price_usd),
        liquidityUsd: a.total_reserve_in_usd == null ? null : num(a.total_reserve_in_usd),
        volume24h: (a.volume_usd as Record<string, unknown> | undefined)?.h24 == null ? null : num((a.volume_usd as Record<string, unknown>).h24),
      });
    }
  }
  return out;
}

export type TokenInfo = {
  gtScore: number | null;
  gtScoreDetails: Record<string, number>;
  gtVerified: boolean;
  holderCount: number | null;
  distribution: { top10: number; r11_20: number; r21_40: number; rest: number } | null;
  mintAuthority: "yes" | "no" | "unknown";
  freezeAuthority: "yes" | "no" | "unknown";
  honeypot: "yes" | "no" | "unknown";
  developerHoldingPct: number | null;
  developerAddress?: string;
  websites: string[];
  twitter?: string;
  telegram?: string;
  description?: string;
  categories: string[];
};

function triState(v: unknown): "yes" | "no" | "unknown" {
  if (v === true || v === "yes") return "yes";
  if (v === false || v === "no") return "no";
  return "unknown";
}

export async function getTokenInfo(address: string): Promise<TokenInfo> {
  const r = await cg<JsonApi<Record<string, unknown>>>(`onchain/networks/solana/tokens/${address}/info`);
  const a = r.data.attributes;
  const h = a.holders as { count?: number; distribution_percentage?: Record<string, string> } | null;
  const d = h?.distribution_percentage;
  return {
    gtScore: a.gt_score == null ? null : num(a.gt_score),
    gtScoreDetails: Object.fromEntries(Object.entries((a.gt_score_details as Record<string, unknown>) ?? {}).map(([k, v]) => [k, num(v)])),
    gtVerified: a.gt_verified === true,
    holderCount: h?.count ?? null,
    distribution: d ? { top10: num(d.top_10), r11_20: num(d["11_20"]), r21_40: num(d["21_40"]), rest: num(d.rest) } : null,
    mintAuthority: triState(a.mint_authority),
    freezeAuthority: triState(a.freeze_authority),
    honeypot: triState(a.is_honeypot),
    developerHoldingPct: a.developer_holding_percentage == null ? null : num(a.developer_holding_percentage),
    developerAddress: (a.developer_address as string) || undefined,
    websites: (a.websites as string[]) ?? [],
    twitter: (a.twitter_handle as string) || undefined,
    telegram: (a.telegram_handle as string) || undefined,
    description: (a.description as string) || undefined,
    categories: (a.categories as string[]) ?? [],
  };
}

export type Holder = { rank: number; address: string; label: string | null; amount: number; pct: number; valueUsd: number };

export async function getTopHolders(address: string): Promise<Holder[]> {
  const r = await cg<JsonApi<{ holders: Record<string, unknown>[] }>>(`onchain/networks/solana/tokens/${address}/top_holders`);
  return (r.data.attributes.holders ?? []).map((h) => ({
    rank: num(h.rank),
    address: String(h.address),
    label: (h.label as string) || null,
    amount: num(h.amount),
    pct: num(h.percentage),
    valueUsd: num(h.value),
  }));
}

export type Pool = {
  address: string;
  name: string;
  dex: string;
  createdAt: string | null;
  reserveUsd: number;
  volume24h: number;
  priceUsd: number;
  baseIsToken: boolean;
  buys24h: number;
  sells24h: number;
  buyers24h: number;
  sellers24h: number;
  change24h: number;
  baseToken?: string;
  quoteToken?: string;
};

export function parsePool(p: JsonApiList<Record<string, unknown>>["data"][number], token?: string): Pool {
  const a = p.attributes;
  const tx = (a.transactions as Record<string, Record<string, number>> | undefined)?.h24 ?? {};
  const base = p.relationships?.base_token?.data?.id?.replace(/^solana_/, "");
  const quote = p.relationships?.quote_token?.data?.id?.replace(/^solana_/, "");
  const baseIsToken = token ? base === token : true;
  return {
    address: String(a.address),
    name: String(a.name ?? ""),
    dex: p.relationships?.dex?.data?.id ?? "",
    createdAt: (a.pool_created_at as string) ?? null,
    reserveUsd: num(a.reserve_in_usd),
    volume24h: num((a.volume_usd as Record<string, unknown>)?.h24),
    priceUsd: num(baseIsToken ? a.base_token_price_usd : a.quote_token_price_usd),
    baseIsToken,
    buys24h: num(tx.buys),
    sells24h: num(tx.sells),
    buyers24h: num(tx.buyers),
    sellers24h: num(tx.sellers),
    change24h: num((a.price_change_percentage as Record<string, unknown>)?.h24),
    baseToken: base,
    quoteToken: quote,
  };
}

/**
 * Pools can report fake reserves: a scam token priced at its own made-up value and paired
 * with SOL shows "$2B liquidity" with almost no trading. Real pools turn over a meaningful
 * share of their reserve; brand-new giant pools with little volume are not credible.
 */
export function isSuspiciousPool(p: Pick<Pool, "reserveUsd" | "volume24h" | "createdAt">, now = Date.now()) {
  if (p.reserveUsd <= 1_000_000) return false;
  const ageDays = p.createdAt ? (now - Date.parse(p.createdAt)) / 86_400_000 : Infinity;
  const reservePerVolume = p.reserveUsd / Math.max(1, p.volume24h);
  return (ageDays < 30 && reservePerVolume > 20) || reservePerVolume > 1000;
}

export function credibleLiquidity(pools: Pool[]) {
  return pools.filter((p) => !isSuspiciousPool(p)).reduce((s, p) => s + p.reserveUsd, 0);
}

/** The deepest pool whose liquidity is believable (falls back to the busiest if none are). */
export function mainPool(pools: Pool[]): Pool | undefined {
  const ok = pools.filter((p) => !isSuspiciousPool(p));
  if (ok.length) return [...ok].sort((a, b) => b.reserveUsd - a.reserveUsd)[0];
  return [...pools].sort((a, b) => b.volume24h - a.volume24h)[0];
}

export async function getPool(address: string): Promise<Pool> {
  const r = await cg<JsonApi<Record<string, unknown>>>(`onchain/networks/solana/pools/${address}`);
  return parsePool(r.data);
}

/** Daily candles for a pool, priced in USD for the given side's token. [t(ms), close, volumeUsd] */
export async function getPoolDaily(pool: string, token: string, days: number): Promise<{ t: number; close: number; volume: number }[]> {
  const r = await cg<{ data: { attributes: { ohlcv_list: number[][] } } }>(`onchain/networks/solana/pools/${pool}/ohlcv/day`, {
    limit: Math.min(1000, Math.max(2, days)),
    currency: "usd",
    token,
  });
  return (r.data.attributes.ohlcv_list ?? []).map((c) => ({ t: c[0] * 1000, close: num(c[4]), volume: num(c[5]) })).sort((a, b) => a.t - b.t);
}

export async function getTokenPools(address: string): Promise<Pool[]> {
  const r = await cg<JsonApiList<Record<string, unknown>>>(`onchain/networks/solana/tokens/${address}/pools`, { page: 1 });
  return r.data.map((p) => parsePool(p, address));
}

export type HolderPoint = { t: number; holders: number };

export async function getHoldersChart(address: string, days: "7" | "30" | "max" = "30"): Promise<HolderPoint[]> {
  const r = await cg<JsonApi<{ token_holders_list: [string, number][] }>>(`onchain/networks/solana/tokens/${address}/holders_chart`, { days });
  return (r.data.attributes.token_holders_list ?? []).map(([t, h]) => ({ t: new Date(t).getTime(), holders: num(h) }));
}

export type SearchHit = { address: string; name: string; symbol: string; image?: string; liquidityUsd: number; volume24h: number };

/** Search Solana tokens by name or symbol via pool search, merged per base token. */
export async function searchTokens(query: string): Promise<SearchHit[]> {
  const r = await cg<JsonApiList<Record<string, unknown>>>("onchain/search/pools", { query, network: "solana", include: "base_token" });
  const tokens = new Map((r.included ?? []).map((i) => [i.id.replace(/^solana_/, ""), i.attributes]));
  const hits = new Map<string, SearchHit>();
  for (const p of r.data) {
    const base = p.relationships?.base_token?.data?.id?.replace(/^solana_/, "");
    if (!base) continue;
    const t = tokens.get(base);
    const prev = hits.get(base);
    const liq = num(p.attributes.reserve_in_usd);
    const vol = num((p.attributes.volume_usd as Record<string, unknown>)?.h24);
    if (prev) {
      prev.liquidityUsd += liq;
      prev.volume24h += vol;
    } else {
      const img = t?.image_url as string | undefined;
      hits.set(base, {
        address: base,
        name: String(t?.name ?? p.attributes.name),
        symbol: String(t?.symbol ?? "?"),
        image: img && img !== "missing.png" ? img : undefined,
        liquidityUsd: liq,
        volume24h: vol,
      });
    }
  }
  return [...hits.values()].sort((a, b) => b.liquidityUsd - a.liquidityUsd).slice(0, 8);
}

export const WELL_KNOWN = [
  { address: "So11111111111111111111111111111111111111112", symbol: "SOL" },
  { address: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", symbol: "USDC" },
  { address: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", symbol: "JUP" },
  { address: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", symbol: "BONK" },
  { address: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", symbol: "WIF" },
];
