// "Solana Wrapped": a wallet's year in numbers, from Coingecko wallet transfers (dated, this year)
// and Coingecko wallet P&L (all-time trading stats; the endpoint has no date range).

import { NATIVE_SOL, analyze, isDust, type Transfer } from "./poison";
import type { TokenPnl } from "./xray";

const DAY = 86_400_000;
const WINDOW_DAYS = 30; // the transfers endpoint takes at most a 30-day range

/** 30-day windows (unix seconds) covering the year up to `now`, oldest first. */
export function yearWindows(year: number, now: number): { from: number; to: number }[] {
  const start = Date.UTC(year, 0, 1);
  // A minute back and rounded: Coingecko rejects a "to" in its future.
  const end = Math.min(Date.UTC(year + 1, 0, 1), Math.floor(now / 60_000) * 60_000 - 60_000);
  const out: { from: number; to: number }[] = [];
  for (let t = start; t < end; t += WINDOW_DAYS * DAY) out.push({ from: t / 1000, to: Math.min(t + WINDOW_DAYS * DAY, end) / 1000 });
  return out;
}

const STABLES = new Set([
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
  "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo", // PYUSD
  "USDSwr9ApdHk5bvJKMjzff41FfuX8bSxdKcR81vTwcA", // USDS
]);
const WSOL = "So11111111111111111111111111111111111111112";

/** `line` talks to the reader on the page; `brag` is the same in the first person, for the share card. */
export type Persona = { id: string; title: string; line: string; brag: string };

export type Wrapped = {
  year: number;
  transfers: number;
  activeDays: number;
  longestStreak: number;
  months: number[];
  busiestMonth: number | null;
  tokensTouched: number;
  topTokens: { mint: string; symbol: string; count: number }[];
  sentTo: number;
  dust: number;
  lookalikes: number;
  first: number | null;
  trading: {
    tokens: number;
    realizedUsd: number;
    volumeUsd: number;
    winRate: number | null;
    best: { symbol: string; usd: number } | null;
    worst: { symbol: string; usd: number } | null;
  };
  persona: Persona;
};

export function wrap(wallet: string, year: number, transfers: Transfer[], pnl: TokenPnl[]): Wrapped {
  const inYear = transfers.filter((t) => new Date(t.at).getUTCFullYear() === year);
  // Dust is someone else's doing, so it doesn't count as the wallet's activity.
  const mine = inYear.filter((t) => t.dir === "out" || !isDust(t));

  const days = [...new Set(mine.map((t) => Math.floor(t.at / DAY)))].sort((a, b) => a - b);
  let longest = 0;
  let run = 0;
  days.forEach((d, i) => {
    run = i > 0 && d === days[i - 1] + 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
  });

  const months = Array.from({ length: 12 }, () => 0);
  for (const t of mine) months[new Date(t.at).getUTCMonth()]++;
  const peak = Math.max(...months);

  const byToken = new Map<string, { mint: string; symbol: string; count: number }>();
  for (const t of mine) {
    const mint = t.mint === WSOL ? NATIVE_SOL : t.mint;
    const e = byToken.get(mint) ?? { mint, symbol: mint === NATIVE_SOL ? "SOL" : t.symbol || "?", count: 0 };
    e.count++;
    byToken.set(mint, e);
  }
  const topTokens = [...byToken.values()].sort((a, b) => b.count - a.count).slice(0, 5);

  const traded = pnl.filter((t) => t.buyCount + t.sellCount > 0 && !STABLES.has(t.mint));
  const closed = traded.filter((t) => t.sellCount > 0);
  const ranked = [...closed].sort((a, b) => b.realizedUsd - a.realizedUsd);
  const best = ranked[0] && ranked[0].realizedUsd > 0 ? ranked[0] : null;
  const worstT = ranked.at(-1);
  const worst = worstT && worstT.realizedUsd < 0 ? worstT : null;
  const trading = {
    tokens: traded.length,
    realizedUsd: traded.reduce((s, t) => s + t.realizedUsd, 0),
    // Every swap buys something, so what was bought (stables included) is the volume.
    volumeUsd: pnl.reduce((s, t) => s + t.boughtUsd, 0),
    winRate: closed.length ? closed.filter((t) => t.realizedUsd > 0).length / closed.length : null,
    best: best ? { symbol: best.symbol, usd: best.realizedUsd } : null,
    worst: worst ? { symbol: worst.symbol, usd: worst.realizedUsd } : null,
  };

  const poison = analyze(wallet, inYear);
  const incoming = inYear.filter((t) => t.dir === "in").length;
  const w: Omit<Wrapped, "persona"> = {
    year,
    transfers: mine.length,
    activeDays: days.length,
    longestStreak: longest,
    months,
    busiestMonth: peak > 0 ? months.indexOf(peak) : null,
    tokensTouched: byToken.size,
    topTokens,
    sentTo: new Set(mine.filter((t) => t.dir === "out").map((t) => t.to)).size,
    dust: poison.dust.length,
    lookalikes: poison.attacks.length,
    first: mine.length ? Math.min(...mine.map((t) => t.at)) : null,
    trading,
  };
  return { ...w, persona: persona(w, incoming) };
}

/** One label for the year, picked by the first rule that fits. */
export function persona(w: Omit<Wrapped, "persona">, incoming: number): Persona {
  const top = w.topTokens[0];
  if (w.transfers === 0) return { id: "ghost", title: "The Ghost", line: "Not a single move all year. Respect.", brag: "Not a single move all year." };
  if (w.tokensTouched >= 30) return { id: "degen", title: "The Degen", line: `${w.tokensTouched} different tokens this year. Every launch was your launch.`, brag: `${w.tokensTouched} different tokens this year. Every launch was my launch.` };
  if (incoming >= 20 && w.dust + w.lookalikes * 5 >= incoming / 2)
    return { id: "magnet", title: "The Scam Magnet", line: "Half your inbox was bait. You didn't bite.", brag: "Half my inbox was bait. I didn't bite." };
  if (w.trading.winRate != null && w.trading.winRate >= 0.6 && w.trading.realizedUsd > 0)
    return { id: "sniper", title: "The Sniper", line: `${Math.round(w.trading.winRate * 100)}% of your closed trades were winners.`, brag: `${Math.round(w.trading.winRate * 100)}% of my closed trades were winners.` };
  if (w.activeDays >= 120) return { id: "daily", title: "The Daily Driver", line: `On-chain ${w.activeDays} days this year. Solana is your bank.`, brag: `On-chain ${w.activeDays} days this year. Solana is my bank.` };
  if (top && STABLES.has(top.mint)) return { id: "saver", title: "The Stablecoin Saver", line: `${top.symbol} was your most-moved token. Steady hands.`, brag: `${top.symbol} was my most-moved token. Steady hands.` };
  return { id: "holder", title: "The Holder", line: "Few moves, on purpose. Patience is a strategy.", brag: "Few moves, on purpose. Patience is a strategy." };
}
