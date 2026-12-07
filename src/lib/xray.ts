import { cg, num } from "./cg";
import type { Holding } from "./wallet-data";

export type TokenPnl = {
  mint: string;
  symbol: string;
  name: string;
  realizedUsd: number;
  unrealizedUsd: number | null;
  avgBuyUsd: number;
  avgSellUsd: number;
  buyCount: number;
  sellCount: number;
  boughtAmount: number;
  soldAmount: number;
  boughtUsd: number;
  soldUsd: number;
};

type PnlResp = {
  data: {
    attributes: {
      total_realized_pnl_usd: string | number;
      total_unrealized_pnl_usd: string | number;
      total_tokens: number;
      token_stats: Record<string, unknown>[];
    };
  };
};

const n0 = (v: unknown) => (v == null ? null : num(v));

export async function getPnl(address: string, maxPages = 5) {
  const tokens: TokenPnl[] = [];
  let realized = 0;
  let unrealized = 0;
  let total = 0;
  for (let page = 1; page <= maxPages; page++) {
    const r = await cg<PnlResp>(`onchain/wallets/${address}/pnl`, { networks: "solana", per_page: 300, page });
    const a = r.data.attributes;
    if (page === 1) {
      realized = num(a.total_realized_pnl_usd);
      unrealized = num(a.total_unrealized_pnl_usd);
      total = a.total_tokens;
    }
    for (const t of a.token_stats) {
      tokens.push({
        mint: String(t.address),
        symbol: String(t.symbol ?? "?"),
        name: String(t.name ?? ""),
        realizedUsd: num(t.realized_pnl_usd),
        unrealizedUsd: n0(t.unrealized_pnl_usd),
        avgBuyUsd: num(t.average_buy_price_usd),
        avgSellUsd: num(t.average_sell_price_usd),
        buyCount: num(t.total_buy_count),
        sellCount: num(t.total_sell_count),
        boughtAmount: num(t.total_buy_token_amount),
        soldAmount: num(t.total_sell_token_amount),
        boughtUsd: num(t.total_buy_usd),
        soldUsd: num(t.total_sell_usd),
      });
    }
    if (a.token_stats.length < 300 || tokens.length >= total) break;
  }
  return { tokens, realizedUsd: realized, unrealizedUsd: unrealized, totalTokens: total };
}

export type LossRow = {
  mint: string;
  symbol: string;
  name: string;
  /** Tokens covered by the basis: bought and still held. */
  amount: number;
  /** Tokens held beyond what was bought (airdrops, transfers in): not in the basis or the value. */
  uncostedAmount: number;
  avgCostUsd: number | null; // null = no purchase on record (airdrop / transfer in)
  costBasisUsd: number | null;
  valueUsd: number;
  unrealizedUsd: number | null;
  reserveUsd: number | null;
  sellable: boolean;
};

/**
 * Open positions with their average-cost basis. A loss here is "unrealised": it only becomes
 * a tax loss when the position is disposed of (sold), or by a negligible-value claim where allowed.
 */
/** Dollar stablecoins: their tiny price wobbles aren't losses worth reporting. */
export const STABLECOINS = new Set([
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
  "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo", // PYUSD
  "USDSwr9ApdHk5bvJKMjzff41FfuX8bSxdKcR81vTwcA", // USDS
]);

export function buildLossRows(holdings: Holding[], pnl: TokenPnl[]): LossRow[] {
  const byMint = new Map(pnl.map((p) => [p.mint, p]));
  const rows: LossRow[] = [];
  for (const h of holdings) {
    if (h.native || h.balance <= 0 || STABLECOINS.has(h.mint)) continue;
    const p = byMint.get(h.mint);
    const avg = p && p.boughtUsd > 0 && p.avgBuyUsd > 0 ? p.avgBuyUsd : null;
    // Only tokens actually bought and not yet sold have a purchase price. Anything beyond that
    // (airdrops, transfers in) has no basis on record, so it's left out instead of priced as bought.
    const bought = p && p.boughtAmount > 0 ? Math.max(0, p.boughtAmount - p.soldAmount) : h.balance;
    const amount = avg == null ? h.balance : Math.min(h.balance, bought);
    const value = (h.valueUsd ?? 0) * (h.balance > 0 ? amount / h.balance : 0);
    const basis = avg == null ? null : avg * amount;
    if (avg != null && amount <= 0) continue; // everything bought was sold; what's left came in for free
    rows.push({
      mint: h.mint,
      symbol: h.symbol,
      name: h.name,
      amount,
      uncostedAmount: avg == null ? h.balance : h.balance - amount,
      avgCostUsd: avg,
      costBasisUsd: basis,
      valueUsd: value,
      unrealizedUsd: basis == null ? null : value - basis,
      reserveUsd: h.reserveUsd,
      sellable: (h.reserveUsd ?? 0) >= 1_000,
    });
  }
  return rows.sort((a, b) => (a.unrealizedUsd ?? 0) - (b.unrealizedUsd ?? 0));
}

export type Country = "us" | "uk" | "ca" | "au" | "in" | "other";

export const COUNTRY_NOTES: Record<Country, { label: string; currency: string; summary: string; rules: string[] }> = {
  us: {
    label: "United States",
    currency: "usd",
    summary: "Crypto is property. Losses count once you sell or swap, and can offset gains plus up to $3,000 of income a year.",
    rules: [
      "You must dispose of the token (sell or swap, even for a tiny amount) before 31 December for the loss to count this year.",
      "A token simply falling in price, or burning it, generally doesn't create a deductible loss for individuals.",
      "Unused losses carry forward to future years.",
    ],
  },
  uk: {
    label: "United Kingdom",
    currency: "gbp",
    summary: "Losses on disposal offset gains. If a token is worthless, you can make a negligible value claim without selling.",
    rules: [
      "Selling or swapping realises the loss for the tax year (6 April to 5 April).",
      "For tokens with no market, HMRC accepts a negligible value claim.",
      "Watch the 30-day 'bed and breakfasting' rule if you buy the same token back.",
    ],
  },
  ca: {
    label: "Canada",
    currency: "cad",
    summary: "Half of a capital loss is allowable against taxable capital gains once you dispose of the token.",
    rules: ["Dispose of the token to realise the loss.", "The superficial loss rule denies the loss if you rebuy within 30 days."],
  },
  au: {
    label: "Australia",
    currency: "aud",
    summary: "A capital loss on disposal offsets capital gains. The ATO looks closely at sell-and-rebuy 'wash sales'.",
    rules: ["Dispose of the token to realise the loss (tax year ends 30 June).", "Losses carry forward but can't reduce ordinary income."],
  },
  in: {
    label: "India",
    currency: "inr",
    summary: "Crypto gains are taxed at a flat 30%, and losses can't be set off against any income or carried forward.",
    rules: ["This report is still useful as a record, but harvesting losses doesn't reduce Indian tax."],
  },
  other: {
    label: "Other country",
    currency: "usd",
    summary: "Rules differ a lot between countries. Use this report as a starting point for your accountant.",
    rules: [],
  },
};
