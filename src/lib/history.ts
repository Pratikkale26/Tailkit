import { cg, num } from "./cg";
import { getTokenPools, type TokenSummary } from "./onchain";

export type PricePoint = { t: number; p: number }; // t in ms

/**
 * Daily USD prices for a Solana token from `fromMs` to now.
 * Listed coins use Coingecko's full market history; long-tail tokens fall back to the
 * deepest pool's daily candles (which includes dead tokens — their pools keep history).
 */
export async function getDailyPrices(token: Pick<TokenSummary, "address" | "coingeckoId">, fromMs: number): Promise<{ points: PricePoint[]; source: string }> {
  if (token.coingeckoId) {
    try {
      const r = await cg<{ prices: [number, number][] }>(`coins/${token.coingeckoId}/market_chart/range`, {
        vs_currency: "usd",
        from: Math.floor(fromMs / 1000),
        to: Math.floor(Date.now() / 1000),
      });
      const pts = (r.prices ?? []).map(([t, p]) => ({ t, p: num(p) })).filter((x) => x.p > 0);
      if (pts.length > 1) return { points: thinToDaily(pts), source: `/coins/${token.coingeckoId}/market_chart/range` };
    } catch {
      // fall through to pool candles
    }
  }
  const pools = await getTokenPools(token.address);
  const top = [...pools].sort((a, b) => b.reserveUsd - a.reserveUsd)[0];
  if (!top) throw new Error("No trading pools found for this token, so there's no price history.");
  const days = Math.min(1000, Math.max(2, Math.ceil((Date.now() - fromMs) / 86_400_000) + 1));
  const r = await cg<{ data: { attributes: { ohlcv_list: number[][] } } }>(`onchain/networks/solana/pools/${top.address}/ohlcv/day`, {
    limit: days,
    currency: "usd",
    token: token.address,
  });
  const pts = (r.data.attributes.ohlcv_list ?? [])
    .map((c) => ({ t: c[0] * 1000, p: num(c[4]) }))
    .filter((x) => x.p > 0 && x.t >= fromMs - 86_400_000)
    .sort((a, b) => a.t - b.t);
  return { points: pts, source: `/onchain/networks/solana/pools/${top.address}/ohlcv/day` };
}

/** Keep one point per UTC day (the last), plus the very last point. */
function thinToDaily(pts: PricePoint[]): PricePoint[] {
  const byDay = new Map<number, PricePoint>();
  for (const x of pts) byDay.set(Math.floor(x.t / 86_400_000), x);
  return [...byDay.values()].sort((a, b) => a.t - b.t);
}

/** Price on or just after a date (first point at or after `t`), or the closest earlier one. */
export function priceAt(points: PricePoint[], t: number): PricePoint | null {
  if (!points.length) return null;
  return points.find((x) => x.t >= t - 43_200_000) ?? points[points.length - 1];
}
