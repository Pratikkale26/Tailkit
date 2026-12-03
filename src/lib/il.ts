// Impermanent loss maths. Prices are "token A priced in token B" (e.g. SOL in USDC).

/** Full-range constant-product (x·y=k, 50/50) IL for a price ratio r = P_now / P_entry. */
export function ilFullRange(r: number): number {
  if (!(r > 0)) return 0;
  return (2 * Math.sqrt(r)) / (1 + r) - 1;
}

/** Token amounts held by a concentrated position with liquidity L at price p, range [pa, pb]. */
function clAmounts(L: number, p: number, pa: number, pb: number) {
  const s = Math.sqrt(p);
  const sa = Math.sqrt(pa);
  const sb = Math.sqrt(pb);
  if (p <= pa) return { x: L * (1 / sa - 1 / sb), y: 0 };
  if (p >= pb) return { x: 0, y: L * (sb - sa) };
  return { x: L * (1 / s - 1 / sb), y: L * (s - sa) };
}

export type Position = {
  /** Value of the LP position at the new price, in token B. */
  lpValue: number;
  /** Value of simply holding the entry amounts, in token B. */
  holdValue: number;
  /** lpValue / holdValue − 1 (≤ 0). */
  il: number;
  inRange: boolean;
  entry: { x: number; y: number };
  now: { x: number; y: number };
};

/**
 * A position opened with `deposit` (in token B) at price p0, valued at p1.
 * Omit pa/pb for full range.
 */
export function position(p0: number, p1: number, deposit: number, range?: { pa: number; pb: number }): Position {
  if (!range) {
    // Full range: half in each token at entry; x·y = k thereafter.
    const x0 = deposit / 2 / p0;
    const y0 = deposit / 2;
    const k = x0 * y0;
    const x1 = Math.sqrt(k / p1);
    const y1 = Math.sqrt(k * p1);
    const lpValue = x1 * p1 + y1;
    const holdValue = x0 * p1 + y0;
    return { lpValue, holdValue, il: lpValue / holdValue - 1, inRange: true, entry: { x: x0, y: y0 }, now: { x: x1, y: y1 } };
  }
  const { pa, pb } = range;
  const unit = clAmounts(1, p0, pa, pb);
  const unitValue = unit.x * p0 + unit.y;
  const L = unitValue > 0 ? deposit / unitValue : 0;
  const e = clAmounts(L, p0, pa, pb);
  const n = clAmounts(L, p1, pa, pb);
  const lpValue = n.x * p1 + n.y;
  const holdValue = e.x * p1 + e.y;
  return { lpValue, holdValue, il: holdValue > 0 ? lpValue / holdValue - 1 : 0, inRange: p1 > pa && p1 < pb, entry: e, now: n };
}

/** Pool fee tier from a pool name like "SOL / USDC 0.04%", if present. */
export function feeFromName(name: string): number | null {
  const m = name.match(/(\d+(?:\.\d+)?)\s*%/);
  return m ? Number(m[1]) : null;
}

/** Typical fee tier by DEX when the pool doesn't say. */
export function defaultFee(dex: string): number {
  if (/pump/.test(dex)) return 0.25;
  if (/meteora/.test(dex)) return 0.25;
  if (/orca/.test(dex)) return 0.3;
  if (/raydium-clmm/.test(dex)) return 0.25;
  if (/raydium/.test(dex)) return 0.25;
  return 0.3;
}
