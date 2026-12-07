// Cash Out Rate: what a stablecoin or SOL actually sells for in local money on real exchanges,
// compared with Coingecko's price at the official exchange rate. Exchange prices come from
// Coingecko's per-exchange tickers; junk (stale, anomalous, no spread, no depth) is filtered out
// and shown as such, never ranked.

export type CashCoin = "usdt" | "usdc" | "sol";

export const COINS: Record<CashCoin, { id: string; symbol: string; mint: string; decimals: number }> = {
  usdt: { id: "tether", symbol: "USDT", mint: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", decimals: 6 },
  usdc: { id: "usd-coin", symbol: "USDC", mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", decimals: 6 },
  sol: { id: "solana", symbol: "SOL", mint: "So11111111111111111111111111111111111111112", decimals: 9 },
};

/**
 * Local-currency markets per currency: exchange → coins it trades against that currency.
 * Found by paging Coingecko's tickers for every exchange on 7 Dec 2026; listed best-known first.
 */
const A: CashCoin[] = ["usdt", "usdc", "sol"];
export const MARKETS: Record<string, Record<string, CashCoin[]>> = {
  usd: { kraken: A, bitfinex: A, binance: A, coinjar: A, bybit_spot: ["usdt"], bitso: ["sol"] },
  eur: { kraken: A, bybit_spot: A, bitvavo: ["usdc", "sol"], binance: ["sol"] },
  gbp: { kraken: A, coinjar: A },
  aud: { kraken: A, coinjar: A },
  cad: { kraken: A },
  chf: { kraken: ["usdt", "usdc"] },
  jpy: { kraken: ["usdt"], binance: ["sol"] },
  inr: { wazirx: A, coindcx: ["usdt", "usdc"] },
  ngn: { luno: ["usdt", "sol"] },
  zar: { valr: A, luno: A, binance: ["usdt"] },
  brl: { foxbit: A, binance: A, bitso: ["usdt"] },
  ars: { bitso: ["usdt"], binance: ["usdt", "usdc"] },
  mxn: { bitso: ["usdt", "sol"], binance: A },
  try: { paribu: A, btcturk: A, binance: A },
  thb: { bitkub: A, binance: A },
  idr: { toko_crypto: A, binance: A, luno: ["usdt"], indodax: A },
  php: { coinspro: A },
  krw: { upbit: A },
  clp: { buda: A },
  cop: { buda: A },
  myr: { luno: ["sol"] },
  aed: { binance: ["usdt"], bybit_spot: ["usdt"] },
  pln: { bybit_spot: ["usdt"] },
};

export const EXCHANGE_IDS = [...new Set(Object.values(MARKETS).flatMap((m) => Object.keys(m)))];

/** Which (exchange, coin) pairs to look up for a currency, limited to the given coins. */
export function lookups(currency: string, coins: CashCoin[]): { exchange: string; coin: CashCoin }[] {
  return Object.entries(MARKETS[currency] ?? {}).flatMap(([exchange, listed]) => coins.filter((c) => listed.includes(c)).map((coin) => ({ exchange, coin })));
}

/** Coins worth comparing: the one you hold, and the stablecoins it can be swapped into on Solana first. */
export function routeCoins(coin: CashCoin): CashCoin[] {
  return coin === "sol" ? ["sol", "usdc", "usdt"] : coin === "usdc" ? ["usdc", "usdt"] : ["usdt", "usdc"];
}

export type Ticker = {
  base: string;
  target: string;
  coin_id?: string;
  market?: { name?: string; identifier?: string };
  last?: number;
  bid_ask_spread_percentage?: number | null;
  cost_to_move_down_usd?: number | null;
  last_traded_at?: string | null;
  is_stale?: boolean;
  is_anomaly?: boolean;
  trade_url?: string | null;
};

export const MAX_SPREAD_PCT = 3;
export const MIN_DEPTH_USD = 1_000;
export const MAX_AGE_HOURS = 6;

export type Market = {
  exchange: string;
  exchangeName: string;
  /** Last traded price in local currency per coin. */
  price: number;
  spreadPct: number;
  /** Dollars of selling that moves the price down 2% (Coingecko's order-book depth). */
  depthUsd: number;
  tradedAt: number;
  url?: string;
};

export type Rejected = { exchange: string; exchangeName: string; reason: string };

/** The coin's market in `currency` on one exchange, or why it can't be trusted. */
export function pickMarket(tickers: Ticker[], coinId: string, currency: string, exchange: string, now = Date.now()): Market | Rejected | null {
  const t = tickers.find((x) => x.coin_id === coinId && x.target?.toLowerCase() === currency && x.market?.identifier === exchange);
  if (!t) return null;
  const name = t.market?.name ?? exchange;
  const reject = (reason: string): Rejected => ({ exchange, exchangeName: name, reason });
  const spread = t.bid_ask_spread_percentage;
  const depth = t.cost_to_move_down_usd ?? 0;
  const traded = t.last_traded_at ? Date.parse(t.last_traded_at) : NaN;
  if (!t.last || t.last <= 0) return reject("no price");
  if (t.is_stale) return reject("Coingecko marks this price as stale");
  if (t.is_anomaly) return reject("Coingecko flags this price as an anomaly");
  if (spread == null || !(spread > 0) || spread > MAX_SPREAD_PCT) return reject(spread == null ? "no order-book data" : `order book looks broken (spread ${spread}%)`);
  if (depth < MIN_DEPTH_USD) return reject(`almost no buyers (${Math.round(depth).toLocaleString("en-US")} USD of depth)`);
  if (!Number.isFinite(traded) || now - traded > MAX_AGE_HOURS * 3_600_000) return reject("no trade in the last 6 hours");
  return { exchange, exchangeName: name, price: t.last, spreadPct: spread, depthUsd: depth, tradedAt: traded, url: t.trade_url ?? undefined };
}

export const isMarket = (m: Market | Rejected | null): m is Market => !!m && "price" in m;

export type Route = {
  /** Coin sold on the exchange. */
  coin: CashCoin;
  /** Set when a Jupiter swap on Solana comes first, e.g. USDC → USDT. */
  swapFrom?: CashCoin;
  /** Amount of `coin` that reaches the exchange. */
  amount: number;
  market: Market;
  /** Estimated local money received: amount × price, less half the spread (selling hits the bid). */
  receive: number;
  /** This sale in USD against the market's 2% depth: above 1 means the price will slip more than 2%. */
  depthUse: number;
};

export function estimate(coin: CashCoin, amount: number, market: Market, coinUsd: number, swapFrom?: CashCoin): Route {
  const receive = amount * market.price * (1 - market.spreadPct / 200);
  return { coin, swapFrom, amount, market, receive, depthUse: (amount * coinUsd) / market.depthUsd };
}

/** Best first. A winner is only named when it beats the runner-up by more than `band` (fees are bigger than tiny gaps). */
export function rank(routes: Route[], band = 0.005): { routes: Route[]; clearWinner: boolean } {
  const sorted = [...routes].sort((a, b) => b.receive - a.receive);
  const clearWinner = sorted.length === 1 || (sorted.length > 1 && sorted[0].receive > sorted[1].receive * (1 + band));
  return { routes: sorted, clearWinner };
}

/** How far a local price sits from Coingecko's price at the official rate, as a fraction (+0.105 = 10.5% more). */
export const premium = (localPrice: number, referencePrice: number) => (referencePrice > 0 ? localPrice / referencePrice - 1 : 0);
