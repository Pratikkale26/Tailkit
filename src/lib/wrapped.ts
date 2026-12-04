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

/**
 * `line` talks to the reader on the page; `brag` is the same in the first person, for the share card.
 * `why` names the measured number that earned it, so the label can always be checked.
 */
export type Persona = { id: string; title: string; line: string; brag: string; why: string };

/** The measured numbers the personas are picked from. */
export type Signals = {
  transfers: number;
  tokensTouched: number;
  activeDays: number;
  incoming: number;
  dust: number;
  lookalikes: number;
  /** Distinct pump.fun tokens (their mints end in "pump"). */
  pumpTokens: number;
  solOut: number;
  stableOut: number;
  stableShare: number;
  solShare: number;
  /** Share of transfers between midnight and 5am, and on Saturday or Sunday, in the viewer's time zone. */
  nightShare: number;
  weekendShare: number;
  // All-time, from Coingecko wallet P&L:
  closed: number;
  winRate: number | null;
  realizedUsd: number;
  bought: number;
  neverSold: number;
};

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
  signals: Signals;
  persona: Persona;
  /** Other personas that also fit, in the same order. */
  alsoFits: Persona[];
};

/** `tzOffsetMin` is `Date#getTimezoneOffset()` of the viewer, so "midnight" means their midnight. */
export function wrap(wallet: string, year: number, transfers: Transfer[], pnl: TokenPnl[], tzOffsetMin = 0): Wrapped {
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
  const isSol = (t: Transfer) => t.mint === NATIVE_SOL || t.mint === WSOL;
  const local = (t: Transfer) => new Date(t.at - tzOffsetMin * 60_000);
  const share = (f: (t: Transfer) => boolean) => (mine.length ? mine.filter(f).length / mine.length : 0);
  const out = mine.filter((t) => t.dir === "out");
  const boughtTokens = traded.filter((t) => t.buyCount > 0);
  const signals: Signals = {
    transfers: mine.length,
    tokensTouched: byToken.size,
    activeDays: days.length,
    incoming: inYear.filter((t) => t.dir === "in").length,
    dust: poison.dust.length,
    lookalikes: poison.attacks.length,
    pumpTokens: [...byToken.keys()].filter((m) => m.endsWith("pump")).length,
    solOut: out.filter(isSol).reduce((s, t) => s + t.amount, 0),
    stableOut: out.filter((t) => STABLES.has(t.mint)).reduce((s, t) => s + t.amount, 0),
    stableShare: share((t) => STABLES.has(t.mint)),
    solShare: share(isSol),
    nightShare: share((t) => local(t).getUTCHours() < 5),
    weekendShare: share((t) => [0, 6].includes(local(t).getUTCDay())),
    closed: closed.length,
    winRate: trading.winRate,
    realizedUsd: trading.realizedUsd,
    bought: boughtTokens.length,
    neverSold: boughtTokens.filter((t) => t.sellCount === 0).length,
  };

  const fits = personas(signals);
  return {
    year,
    transfers: mine.length,
    activeDays: days.length,
    longestStreak: longest,
    months,
    busiestMonth: peak > 0 ? months.indexOf(peak) : null,
    tokensTouched: byToken.size,
    topTokens,
    sentTo: new Set(out.map((t) => t.to)).size,
    dust: poison.dust.length,
    lookalikes: poison.attacks.length,
    first: mine.length ? Math.min(...mine.map((t) => t.at)) : null,
    trading,
    signals,
    persona: fits[0],
    alsoFits: fits.slice(1, 4),
  };
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const n = (x: number) => Math.round(x).toLocaleString("en-US");

/**
 * Every persona the numbers support, most distinctive first. The first is the wallet's persona.
 * Each rule is a measured threshold; the ones from trading use Coingecko's all-time P&L.
 */
export function personas(s: Signals): Persona[] {
  const out: Persona[] = [];
  const add = (id: string, title: string, line: string, brag: string, why: string) => out.push({ id, title, line, brag, why });

  if (s.transfers === 0) {
    add("ghost", "The Ghost", "Zero transactions all year. Ser, are you even on-chain?", "Zero transactions all year. Can't get rugged if you never move.", "0 transfers this year");
    return out;
  }
  if (s.solOut >= 5_000 || s.stableOut >= 500_000) {
    const what = s.solOut >= 5_000 ? `${n(s.solOut)} SOL` : `$${n(s.stableOut)} in stablecoins`;
    add("whale", "The Whale", `You moved ${what} this year. When you move, charts move.`, `Moved ${what} this year. When I move, charts move.`, `${what} sent this year (5,000 SOL or $500k makes a whale)`);
  }
  if (s.pumpTokens >= 10 && s.pumpTokens >= s.tokensTouched * 0.4)
    add("trencher", "The Trencher", `${s.pumpTokens} pump.fun tokens deep. The trenches are home.`, `${s.pumpTokens} pump.fun tokens deep. The trenches are home.`, `${s.pumpTokens} of your ${s.tokensTouched} tokens were pump.fun launches`);
  if (s.closed >= 5 && s.winRate != null && s.winRate >= 0.6 && s.realizedUsd > 0)
    add("sniper", "The Sniper", `${pct(s.winRate)} of your closed trades made money. In, out, no bags.`, `${pct(s.winRate)} hit rate. In, out, no bags.`, `${pct(s.winRate)} win rate over ${s.closed} closed trades (all time)`);
  if (s.closed >= 5 && s.winRate != null && s.winRate <= 0.25 && s.realizedUsd < 0)
    add("exit", "Exit Liquidity", `Only ${pct(s.winRate)} of your closed trades made money. Someone has to buy the top.`, `${pct(s.winRate)} win rate. Someone has to buy the top. It was me.`, `${pct(s.winRate)} win rate over ${s.closed} closed trades (all time)`);
  if (s.bought >= 8 && s.neverSold >= s.bought * 0.7)
    add("diamond", "Diamond Hands", `You bought ${s.bought} tokens and never sold ${s.neverSold}. Those hands don't fold.`, `Bought ${s.bought} tokens, never sold ${s.neverSold}. These hands don't fold.`, `${s.neverSold} of ${s.bought} tokens bought were never sold (all time)`);
  if (s.tokensTouched >= 30)
    add("degen", "The Degen", `${s.tokensTouched} different tokens this year. No chart left un-aped.`, `${s.tokensTouched} different tokens this year. No chart left un-aped.`, `${s.tokensTouched} different tokens moved this year (30+ makes a degen)`);
  if (s.incoming >= 20 && s.dust + s.lookalikes * 5 >= s.incoming / 2)
    add("magnet", "Unruggable", "Half your inbox was bait. You didn't bite.", "Half my inbox was bait. I didn't bite.", `${s.dust} dust transfers and ${s.lookalikes} look-alike addresses out of ${s.incoming} incoming`);
  if (s.activeDays >= 150)
    add("chronic", "Chronically On-chain", `On-chain ${s.activeDays} days this year. Touch grass? Wen.`, `On-chain ${s.activeDays} days this year. Touch grass? Wen.`, `active on ${s.activeDays} days this year (150+)`);
  if (s.transfers >= 30 && s.nightShare >= 0.35)
    add("owl", "The Night Owl", `${pct(s.nightShare)} of your moves happened between midnight and 5am. Sleep is for bears.`, `${pct(s.nightShare)} of my moves between midnight and 5am. Sleep is for bears.`, `${pct(s.nightShare)} of transfers between 00:00 and 05:00 your time`);
  if (s.transfers >= 30 && s.weekendShare >= 0.45)
    add("weekend", "Weekend Warrior", `${pct(s.weekendShare)} of your moves were on Saturdays and Sundays.`, `${pct(s.weekendShare)} of my moves were on weekends. Weekdays are for work.`, `${pct(s.weekendShare)} of transfers on weekends (29% would be normal)`);
  if (s.stableShare >= 0.5)
    add("stable", "Stablecoin Maxi", `${pct(s.stableShare)} of your transfers were stablecoins. Number doesn't go up, and neither does your blood pressure.`, `${pct(s.stableShare)} stablecoins. Number doesn't go up. Neither does my blood pressure.`, `${pct(s.stableShare)} of transfers in USDC, USDT, PYUSD or USDS`);
  if (s.solShare >= 0.7 && s.tokensTouched <= 5)
    add("solmaxi", "SOL Maxi", "Almost everything you moved was SOL. Only one coin matters.", "Almost everything I moved was SOL. Only one coin matters.", `${pct(s.solShare)} of transfers in SOL, ${s.tokensTouched} tokens in total`);
  add("hodler", "The HODLer", `${n(s.transfers)} transfers all year. Low activity, high conviction.`, `${n(s.transfers)} transfers all year. Low activity, high conviction.`, "none of the louder personas fit, so: conviction");
  // The HODLer is the fallback, never an "also".
  return out.length > 1 ? out.filter((p) => p.id !== "hodler") : out;
}
