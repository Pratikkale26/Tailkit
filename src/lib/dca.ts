import type { PricePoint } from "./history";

export type Plan = "weekly" | "monthly";

const DAY = 86_400_000;

/** Buy dates from `from` up to `to`: every 7 days, or the same day each calendar month (clamped to month end). */
export function schedule(from: number, to: number, plan: Plan): number[] {
  const out: number[] = [];
  if (plan === "weekly") {
    for (let t = from; t <= to; t += 7 * DAY) out.push(t);
    return out;
  }
  const d = new Date(from);
  const day = d.getUTCDate();
  for (let i = 0; ; i++) {
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + i;
    const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    const t = Date.UTC(y, m, Math.min(day, last));
    if (t > to) break;
    out.push(t);
  }
  return out;
}

export type DcaResult = {
  buys: { t: number; p: number; units: number }[];
  invested: number;
  units: number;
  avgPrice: number;
  value: number;
  /** Daily value of the holdings and the running total put in. */
  path: { t: number; v: number; invested: number }[];
};

/**
 * Dollar-cost averaging: `amount` USD on each scheduled date, at that day's close
 * (or the next close if a day is missing). Buys before the first price are skipped.
 */
export function dca(points: PricePoint[], from: number, to: number, amount: number, plan: Plan): DcaResult | null {
  if (!points.length || amount <= 0) return null;
  const first = points[0].t;
  const buys: DcaResult["buys"] = [];
  for (const t of schedule(Math.max(from, first - DAY / 2), to, plan)) {
    const pt = points.find((x) => x.t >= t - DAY / 2);
    if (!pt || pt.p <= 0) continue;
    if (buys.length && buys[buys.length - 1].t === pt.t) continue; // two schedule dates on one close
    buys.push({ t: pt.t, p: pt.p, units: amount / pt.p });
  }
  if (!buys.length) return null;

  const path: DcaResult["path"] = [];
  let units = 0;
  let invested = 0;
  let i = 0;
  for (const p of points) {
    if (p.t < buys[0].t || p.t > to + DAY) continue;
    while (i < buys.length && buys[i].t <= p.t) {
      units += buys[i].units;
      invested += amount;
      i++;
    }
    path.push({ t: p.t, v: units * p.p, invested });
  }
  const last = path[path.length - 1];
  const totalUnits = buys.reduce((s, b) => s + b.units, 0);
  const totalIn = buys.length * amount;
  return { buys, invested: totalIn, units: totalUnits, avgPrice: totalIn / totalUnits, value: last ? last.v : 0, path };
}
