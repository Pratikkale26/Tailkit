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

// Errors cross the "use cache" boundary as plain Errors, so the status travels in the message.
const ERR_PREFIX = "CG_UPSTREAM:";

function upstreamError(status: number, body: string) {
  return new Error(`${ERR_PREFIX}${status}:${body}`);
}

export function parseUpstreamError(e: unknown): { status: number; body: string } | null {
  const msg = e instanceof Error ? e.message : String(e);
  const i = msg.indexOf(ERR_PREFIX);
  if (i < 0) return null;
  const rest = msg.slice(i + ERR_PREFIX.length);
  const sep = rest.indexOf(":");
  return { status: parseInt(rest.slice(0, sep), 10) || 502, body: rest.slice(sep + 1) };
}

// Cached by (path, query, ttl). Errors are thrown, so they are never cached.
export async function cgFetch(path: string, query: string, ttl: number): Promise<unknown> {
  "use cache";
  cacheLife({ stale: Math.min(ttl, 300), revalidate: ttl, expire: ttl * 20 });

  const key = process.env.COINGECKO_API_KEY;
  if (!key) throw upstreamError(500, "COINGECKO_API_KEY is not set");

  const res = await fetch(`${BASE}${path}${query ? `?${query}` : ""}`, {
    headers: { "x-cg-pro-api-key": key, accept: "application/json" },
  });
  if (!res.ok) throw upstreamError(res.status, (await res.text()).slice(0, 300));
  return res.json();
}
