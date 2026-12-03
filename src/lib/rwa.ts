import { cg, num } from "./cg";
import { getTokensMeta } from "./onchain";

export type RwaType = "stock" | "etf" | "commodity";

export type RwaSummary = {
  id: string;
  symbol: string;
  name: string;
  image?: string;
  price: number;
  change24h: number;
  marketCap: number;
  volume24h: number;
};

export type SolanaListing = {
  mint: string;
  symbol: string;
  name: string;
  issuer: string;
  price: number | null;
  premiumPct: number | null;
  liquidityUsd: number | null;
  volume24h: number | null;
};

type MarketsRow = { id: string; symbol: string; name: string; image?: string; tokenized_market_data?: Record<string, number> };
type Detail = {
  id: string;
  name: string;
  symbol: string;
  image?: { small?: string } | string;
  tokens?: { symbol: string; name: string; platforms: Record<string, string>; issuer_details?: { name?: string } }[];
  tokenized_market_data?: Record<string, number>;
};

export async function listRwas(type: RwaType, perPage = 24): Promise<RwaSummary[]> {
  const rows = await cg<MarketsRow[]>("rwas/markets", { asset_type: type, order: "market_cap_desc", per_page: perPage });
  return rows
    .filter((r) => r.tokenized_market_data?.current_price)
    .map((r) => ({
      id: r.id,
      symbol: r.symbol.toUpperCase(),
      name: r.name,
      image: r.image,
      price: num(r.tokenized_market_data!.current_price),
      change24h: num(r.tokenized_market_data!.price_change_percentage_24h),
      marketCap: num(r.tokenized_market_data!.market_cap),
      volume24h: num(r.tokenized_market_data!.total_volume),
    }));
}

/** Every Solana mint of an RWA, priced on-chain and compared with Coingecko's cross-issuer price. */
export async function getSolanaListings(id: string) {
  const d = await cg<Detail>(`rwas/${id}`, { tokens: true, tokenized_market_data: true });
  const ref = num(d.tokenized_market_data?.current_price);
  const sol = (d.tokens ?? [])
    .filter((t) => t.platforms?.solana)
    .map((t) => ({ mint: t.platforms.solana, symbol: t.symbol, name: t.name, issuer: t.issuer_details?.name ?? "Unknown issuer" }));
  const meta = await getTokensMeta(sol.map((s) => s.mint), 2);
  const listings: SolanaListing[] = sol.map((s) => {
    const m = meta.get(s.mint);
    const price = m?.priceUsd ?? null;
    return {
      ...s,
      symbol: m?.symbol ?? s.symbol.toUpperCase(),
      price,
      premiumPct: price != null && ref > 0 ? (price / ref - 1) * 100 : null,
      liquidityUsd: m?.liquidityUsd ?? null,
      volume24h: m?.volume24h ?? null,
    };
  });
  const image = typeof d.image === "string" ? d.image : d.image?.small;
  return {
    id: d.id,
    name: d.name,
    symbol: d.symbol.toUpperCase(),
    image,
    ref,
    high24h: num(d.tokenized_market_data?.high_24h),
    low24h: num(d.tokenized_market_data?.low_24h),
    change24h: num(d.tokenized_market_data?.price_change_percentage_24h),
    listings: listings.sort((a, b) => (b.liquidityUsd ?? 0) - (a.liquidityUsd ?? 0)),
  };
}

export async function getRwaChart(id: string, days = 30) {
  const r = await cg<{ tokenized_prices: [number, number][] }>(`rwas/${id}/market_chart`, { days });
  return (r.tokenized_prices ?? []).map(([t, p]) => ({ t, v: num(p) })).filter((x) => x.v > 0);
}

/** NYSE regular session, Mon–Fri 9:30–16:00 New York time (holidays not included). */
export function usMarket(now = Date.now()): { open: boolean; label: string } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "numeric", hour12: false })
      .formatToParts(new Date(now))
      .map((p) => [p.type, p.value]),
  );
  const mins = (Number(parts.hour) % 24) * 60 + Number(parts.minute);
  const weekday = !["Sat", "Sun"].includes(parts.weekday);
  const open = weekday && mins >= 570 && mins < 960;
  return {
    open,
    label: open ? "US market open" : !weekday ? "Weekend: US market closed" : mins < 570 ? "Before US market open" : "After US market close",
  };
}
