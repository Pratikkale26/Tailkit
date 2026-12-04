import { num } from "./cg";

export type Trade = { wallet: string; side: "buy" | "sell"; usd: number; amount: number; at: number; tx: string; dex: string };

type TradesResponse = { data: { attributes: Record<string, unknown> }[] };

/**
 * Coingecko's token trades are labelled relative to each pool's base token, so the direction
 * is worked out from which side of the swap our token is on. Anomalous trades are dropped.
 *
 * Each pool hop is listed as its own trade, so one swap can show up several times: the same fill
 * logged twice, a route that only passes through the token (buy then sell), or an arbitrage loop.
 * Trades are merged per transaction and wallet into their net effect on the token; a transaction
 * that leaves the wallet holding about the same amount is dropped.
 */
export function parseTrades(r: TradesResponse, mint: string): Trade[] {
  return mergeByTx(rawTrades(r, mint));
}

function mergeByTx(trades: Trade[]): Trade[] {
  const seen = new Set<string>();
  const groups = new Map<string, Trade[]>();
  for (const t of trades) {
    const dup = `${t.tx}|${t.wallet}|${t.side}|${t.amount}`;
    if (seen.has(dup)) continue;
    seen.add(dup);
    const k = `${t.tx}|${t.wallet}`;
    groups.set(k, [...(groups.get(k) ?? []), t]);
  }
  const out: Trade[] = [];
  for (const g of groups.values()) {
    if (g.length === 1) {
      out.push(g[0]);
      continue;
    }
    const net = g.reduce((s, t) => s + (t.side === "buy" ? t.amount : -t.amount), 0);
    const gross = g.reduce((s, t) => s + t.amount, 0);
    if (!gross || Math.abs(net) < gross * 0.01) continue; // passed straight through
    const usdPerToken = g.reduce((s, t) => s + t.usd, 0) / gross;
    out.push({ ...g[0], side: net > 0 ? "buy" : "sell", amount: Math.abs(net), usd: Math.abs(net) * usdPerToken });
  }
  return out;
}

function rawTrades(r: TradesResponse, mint: string): Trade[] {
  const out: Trade[] = [];
  for (const { attributes: a } of r.data) {
    if (a.is_anomalous) continue;
    const to = String(a.to_token_address ?? "");
    const from = String(a.from_token_address ?? "");
    const side = to === mint ? "buy" : from === mint ? "sell" : null;
    if (!side) continue;
    out.push({
      wallet: String(a.tx_from_address ?? ""),
      side,
      usd: num(a.volume_in_usd),
      amount: num(side === "buy" ? a.to_token_amount : a.from_token_amount),
      at: Date.parse(String(a.block_timestamp)),
      tx: String(a.tx_hash ?? ""),
      dex: String(a.pool_dex ?? ""),
    });
  }
  return out;
}

export type WalletFlow = { wallet: string; bought: number; sold: number; net: number; trades: number };
export const SIZE_BUCKETS = [
  { id: "small", label: "Under $1k", min: 0, max: 1_000 },
  { id: "mid", label: "$1k to $10k", min: 1_000, max: 10_000 },
  { id: "whale", label: "$10k and up", min: 10_000, max: Infinity },
] as const;

export function summarizeFlow(trades: Trade[]) {
  let bought = 0;
  let sold = 0;
  const wallets = new Map<string, WalletFlow>();
  const buckets = SIZE_BUCKETS.map((b) => ({ ...b, bought: 0, sold: 0, trades: 0 }));
  for (const t of trades) {
    if (t.side === "buy") bought += t.usd;
    else sold += t.usd;
    const w = wallets.get(t.wallet) ?? { wallet: t.wallet, bought: 0, sold: 0, net: 0, trades: 0 };
    if (t.side === "buy") w.bought += t.usd;
    else w.sold += t.usd;
    w.net = w.bought - w.sold;
    w.trades += 1;
    wallets.set(t.wallet, w);
    const b = buckets.find((x) => t.usd >= x.min && t.usd < x.max)!;
    if (t.side === "buy") b.bought += t.usd;
    else b.sold += t.usd;
    b.trades += 1;
  }
  const all = [...wallets.values()];
  const times = trades.map((t) => t.at).filter(Number.isFinite);
  return {
    bought,
    sold,
    net: bought - sold,
    trades: trades.length,
    buyers: all.filter((w) => w.bought > 0).length,
    sellers: all.filter((w) => w.sold > 0).length,
    buckets,
    accumulators: all.filter((w) => w.net > 0).sort((a, b) => b.net - a.net),
    distributors: all.filter((w) => w.net < 0).sort((a, b) => a.net - b.net),
    biggest: [...trades].sort((a, b) => b.usd - a.usd),
    from: times.length ? Math.min(...times) : null,
    to: times.length ? Math.max(...times) : null,
  };
}

export type FlowSummary = ReturnType<typeof summarizeFlow>;
