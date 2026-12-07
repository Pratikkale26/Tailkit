import "server-only";
import { cacheLife } from "next/cache";

const BASE = "https://pro-api.coingecko.com/api/v3/";

const ADDR = "[1-9A-HJ-NP-Za-km-z]{32,44}";

// Only these Coingecko paths can be reached through the proxy, each with a cache TTL (seconds).
// Anything else is rejected so the key can't be used as an open relay.
const ROUTES: { re: RegExp; ttl: number }[] = [
  { re: /^simple\/price$/, ttl: 30 },
  { re: /^simple\/supported_vs_currencies$/, ttl: 86400 },
  { re: /^search$/, ttl: 3600 },
  { re: /^exchange_rates$/, ttl: 600 },
  { re: /^coins\/(?!list$|markets$)[a-z0-9-]+$/, ttl: 300 },
  { re: /^coins\/markets$/, ttl: 120 },
  { re: /^coins\/[a-z0-9-]+\/market_chart(\/range)?$/, ttl: 3600 },
  // Cash Out Rate: local-currency markets for the three coins it sells.
  { re: /^coins\/(tether|usd-coin|solana)\/tickers$/, ttl: 120 },
  { re: new RegExp(`^onchain/simple/networks/solana/token_price/${ADDR}(,${ADDR})*$`), ttl: 30 },
  { re: new RegExp(`^onchain/networks/solana/tokens/${ADDR}$`), ttl: 60 },
  { re: new RegExp(`^onchain/networks/solana/tokens/multi/${ADDR}(,${ADDR}){0,49}$`), ttl: 300 },
  { re: new RegExp(`^onchain/networks/solana/tokens/${ADDR}/(info|top_holders|holders_chart)$`), ttl: 600 },
  { re: new RegExp(`^onchain/networks/solana/tokens/${ADDR}/(pools|trades)$`), ttl: 60 },
  { re: new RegExp(`^onchain/networks/solana/pools/${ADDR}$`), ttl: 60 },
  { re: new RegExp(`^onchain/networks/solana/pools/${ADDR}/ohlcv/(day|hour|minute)$`), ttl: 300 },
  { re: /^onchain\/pools\/megafilter$/, ttl: 60 },
  { re: /^onchain\/search\/pools$/, ttl: 300 },
  { re: new RegExp(`^onchain/wallets/${ADDR}/(balances|pnl)$`), ttl: 60 },
  { re: new RegExp(`^onchain/networks/solana/wallets/${ADDR}/transfers$`), ttl: 60 },
  { re: /^rwas(\/[a-z0-9_-]+)*$/, ttl: 300 },
  { re: /^onchain\/networks\/solana\/trending_pools$/, ttl: 60 },
  { re: /^global$/, ttl: 300 },
  { re: /^nfts\/list$/, ttl: 86400 },
  { re: /^nfts\/markets$/, ttl: 300 },
  { re: /^nfts\/(?!list$|markets$)[a-z0-9-]+$/, ttl: 300 },
];

export function routeTtl(path: string): number | null {
  return ROUTES.find((r) => r.re.test(path))?.ttl ?? null;
}

export type CgResult = { ok: true; data: unknown } | { ok: false; status: number };

/** The proxy's response status for an upstream failure. Upstream bodies are never forwarded: they can echo request details. */
export function proxyStatus(upstream: number): number {
  return upstream === 404 || upstream === 429 || upstream === 400 ? upstream : 502;
}

// Cached by (path, query, ttl). Failures are returned, not thrown: in production Next replaces the
// message of anything thrown inside "use cache", so a thrown status would be lost.
export async function cgFetch(path: string, query: string, ttl: number): Promise<CgResult> {
  "use cache";
  const key = process.env.COINGECKO_API_KEY;
  if (!key) {
    cacheLife("seconds");
    return { ok: false, status: 500 };
  }
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}${query ? `?${query}` : ""}`, {
      headers: { "x-cg-pro-api-key": key, accept: "application/json" },
    });
  } catch {
    cacheLife("seconds");
    return { ok: false, status: 502 };
  }
  if (!res.ok) {
    // "Not found" holds for a while; rate limits and outages are retried almost at once.
    if (res.status === 404) cacheLife("minutes");
    else cacheLife("seconds");
    return { ok: false, status: res.status };
  }
  cacheLife({ stale: Math.min(ttl, 300), revalidate: ttl, expire: ttl * 20 });
  return { ok: true, data: await res.json() };
}
