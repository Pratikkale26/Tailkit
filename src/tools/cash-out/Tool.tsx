"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowRight, Wallet } from "lucide-react";
import { PublicKey, type Connection } from "@solana/web3.js";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { Answer, Badge, ErrorState, ExternalLink, LoadingRows, Notice, Panel, Segmented, Select, ShareButton, ShowData, Stat, cx } from "@/components/ui";
import { useFetch, useQueryState } from "@/lib/hooks";
import { cg } from "@/lib/cg";
import { money } from "@/lib/fx";
import { getQuote } from "@/lib/jupiter";
import { COINS, MARKETS, estimate, isMarket, lookups, pickMarket, premium, rank, routeCoins, type CashCoin, type Market, type Rejected, type Route, type Ticker } from "@/lib/cashout";

const CURRENCIES = Object.keys(MARKETS);
const PAGE = 100;
const MAX_PAGES = 5; // Binance lists some fiat pairs on page 2 to 4 of its USDT tickers
const EXAMPLES = ["inr", "ngn", "ars"];

// Default to the visitor's own currency when we cover it.
const REGION_CURRENCY: Record<string, string> = {
  US: "usd", IN: "inr", NG: "ngn", ZA: "zar", BR: "brl", AR: "ars", MX: "mxn", TR: "try", TH: "thb", ID: "idr", PH: "php", KR: "krw", CL: "clp", CO: "cop",
  MY: "myr", AE: "aed", PL: "pln", GB: "gbp", AU: "aud", CA: "cad", CH: "chf", JP: "jpy",
  ...Object.fromEntries("DE FR ES IT NL BE AT PT IE FI GR SK SI EE LV LT LU MT CY HR".split(" ").map((c) => [c, "eur"])),
};
const noSubscribe = () => () => {};
function guessCurrency() {
  for (const l of navigator.languages ?? [navigator.language]) {
    const region = l.split("-")[1]?.toUpperCase();
    if (region && REGION_CURRENCY[region]) return REGION_CURRENCY[region];
  }
  return "usd";
}

let names: Intl.DisplayNames | null = null;
const currencyName = (c: string) => {
  try {
    names ??= new Intl.DisplayNames(["en"], { type: "currency" });
    return names.of(c.toUpperCase()) ?? c.toUpperCase();
  } catch {
    return c.toUpperCase();
  }
};

type Found = { coin: CashCoin; exchange: string; result: Market | Rejected | null };

/** The coin's market on one exchange, paging until the pair shows up. */
async function findMarket(coin: CashCoin, exchange: string, currency: string, sources: string[]): Promise<Found> {
  const id = COINS[coin].id;
  for (let page = 1; page <= MAX_PAGES; page++) {
    const r = await cg<{ tickers?: Ticker[] }>(`coins/${id}/tickers`, { exchange_ids: exchange, depth: true, page });
    sources.push(`/coins/${id}/tickers?exchange_ids=${exchange}&depth=true&page=${page}`);
    const tickers = r.tickers ?? [];
    const result = pickMarket(tickers, id, currency, exchange);
    if (result || tickers.length < PAGE) return { coin, exchange, result };
  }
  return { coin, exchange, result: null };
}

type PriceResp = Record<string, Record<string, number>>;

async function loadMarkets(coin: CashCoin, currency: string) {
  const coins = routeCoins(coin);
  const sources: string[] = [];
  const ids = coins.map((c) => COINS[c].id).join(",");
  const [prices, ...found] = await Promise.all([
    cg<PriceResp>("simple/price", { ids, vs_currencies: `${currency},usd` }),
    ...lookups(currency, coins).map((l) => findMarket(l.coin, l.exchange, currency, sources).catch(() => ({ ...l, result: null }) as Found)),
  ]);
  sources.unshift(`/simple/price?ids=${ids}&vs_currencies=${currency},usd`);
  return { prices, found, sources };
}

/** Jupiter quotes to swap the coin into each stablecoin on Solana first. */
async function loadSwaps(coin: CashCoin, amount: number) {
  const from = COINS[coin];
  const raw = BigInt(Math.floor(amount * 10 ** from.decimals));
  const out: Partial<Record<CashCoin, number>> = {};
  if (raw <= BigInt(0)) return out;
  await Promise.all(
    routeCoins(coin)
      .filter((c) => c !== coin)
      .map(async (c) => {
        try {
          const q = await getQuote(from.mint, raw, { outputMint: COINS[c].mint, slippageBps: 50 });
          out[c] = Number(q.outAmount) / 10 ** COINS[c].decimals;
        } catch {}
      }),
  );
  return out;
}

async function walletBalances(connection: Connection, owner: PublicKey) {
  const [lamports, ...tokens] = await Promise.all([
    connection.getBalance(owner),
    ...(["usdc", "usdt"] as const).map((c) =>
      connection.getParsedTokenAccountsByOwner(owner, { mint: new PublicKey(COINS[c].mint) }).then((r) => r.value.reduce((s, a) => s + Number(a.account.data.parsed?.info?.tokenAmount?.uiAmount ?? 0), 0)),
    ),
  ]);
  return { sol: lamports / 1e9, usdc: tokens[0], usdt: tokens[1] } as Record<CashCoin, number>;
}

const ago = (t: number) => {
  const m = Math.max(0, Math.round((Date.now() - t) / 60_000));
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
};
const signedPct = (f: number) => `${f >= 0 ? "+" : "−"}${Math.abs(f * 100).toFixed(1)}%`;
function whole(n: number, cur: string) {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: cur.toUpperCase(), maximumFractionDigits: 0, minimumFractionDigits: 0 }).format(n);
  } catch {
    return `${Math.round(n).toLocaleString("en-US")} ${cur.toUpperCase()}`;
  }
}
const usdCompact = (n: number) => (n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(0)}k` : `$${n.toFixed(0)}`);

export default function CashOut() {
  const [coinParam, setCoin] = useQueryState("coin", "usdc");
  const [amountParam, setAmount] = useQueryState("amount", "500");
  const [curParam, setCur] = useQueryState("cur", "");
  const [text, setText] = useState(amountParam);
  const coin: CashCoin = coinParam in COINS ? (coinParam as CashCoin) : "usdc";
  // The browser's locale, read on the client only; the server renders USD.
  const guess = useSyncExternalStore(noSubscribe, guessCurrency, () => "usd");
  const cur = curParam && MARKETS[curParam] ? curParam : guess;
  const amount = Number(amountParam.replace(/,/g, ""));
  const validAmount = Number.isFinite(amount) && amount > 0;
  const commit = (v = text) => {
    const n = Number(v.replace(/,/g, ""));
    if (Number.isFinite(n) && n > 0) setAmount(String(n));
  };

  const markets = useFetch(`cash:${coin}:${cur}`, () => loadMarkets(coin, cur));
  const swaps = useFetch(validAmount ? `cash-swap:${coin}:${amount}` : null, () => loadSwaps(coin, amount));

  const { publicKey } = useWallet();
  const { connection } = useConnection();
  const balances = useFetch(publicKey ? `cash-bal:${publicKey.toBase58()}` : null, () => walletBalances(connection, publicKey!));
  const mine = balances.data?.[coin] ?? 0;

  return (
    <div className="flex flex-col gap-6">
      <div className="card flex flex-col gap-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex min-w-0 flex-1 basis-40 flex-col gap-1.5">
            <span className="eyebrow text-ink-2">You have</span>
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              onBlur={() => commit()}
              onKeyDown={(e) => e.key === "Enter" && commit()}
              inputMode="decimal"
              aria-label={`Amount of ${COINS[coin].symbol}`}
              className="num field h-11 w-full px-3 text-lg font-medium outline-none focus:shadow-[3px_3px_0_0_var(--brand)]"
            />
          </label>
          <Segmented
            options={(Object.keys(COINS) as CashCoin[]).map((c) => ({ id: c, label: COINS[c].symbol }))}
            value={coin}
            onChange={(c) => setCoin(c)}
          />
          <label className="flex min-w-0 basis-56 flex-col gap-1.5">
            <span className="eyebrow text-ink-2">Cash out to</span>
            <Select value={cur} onChange={(e) => setCur(e.target.value)} aria-label="Local currency">
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c.toUpperCase()} · {currencyName(c)}
                </option>
              ))}
            </Select>
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[13px] text-ink-3">
          {publicKey && mine > 0 ? (
            <button
              type="button"
              onClick={() => {
                const v = String(Math.floor(mine * 100) / 100);
                setText(v);
                commit(v);
              }}
              className="num inline-flex items-center gap-1.5 rounded-md border-[1.5px] border-line-strong bg-surface px-2 py-0.5 text-ink-2 hover:border-edge hover:bg-brand hover:text-brand-ink"
            >
              <Wallet className="size-3.5" aria-hidden /> Use my {mine.toLocaleString("en-US", { maximumFractionDigits: 2 })} {COINS[coin].symbol}
            </button>
          ) : null}
          {!EXAMPLES.includes(cur) && (
            <>
              <span>Biggest gaps right now:</span>
              {EXAMPLES.map((c) => (
                <button key={c} type="button" onClick={() => setCur(c)} className="num rounded-md border-[1.5px] border-line-strong bg-surface px-2 py-0.5 text-[12px] text-ink-2 hover:border-edge hover:bg-brand hover:text-brand-ink">
                  {c.toUpperCase()}
                </button>
              ))}
            </>
          )}
        </div>
      </div>

      {markets.error && <ErrorState title="Couldn't load exchange prices" message={markets.error} onRetry={markets.retry} />}
      {(markets.loading || (validAmount && swaps.loading && !swaps.data)) && <LoadingRows rows={4} />}
      {markets.data && !markets.loading && validAmount && !swaps.loading && (
        <Result coin={coin} cur={cur} amount={amount} data={markets.data} swaps={swaps.data ?? {}} />
      )}
      {!validAmount && <p className="text-sm text-ink-3">Enter how much you want to cash out.</p>}
    </div>
  );
}

function Result({ coin, cur, amount, data, swaps }: { coin: CashCoin; cur: string; amount: number; data: Awaited<ReturnType<typeof loadMarkets>>; swaps: Partial<Record<CashCoin, number>> }) {
  const sym = COINS[coin].symbol;
  const ref = data.prices[COINS[coin].id]?.[cur];
  const usdOf = (c: CashCoin) => data.prices[COINS[c].id]?.usd ?? (c === "sol" ? 0 : 1);
  const official = ref ? amount * ref : null;

  const { routes, clearWinner } = useMemo(() => {
    const all: Route[] = [];
    for (const f of data.found) {
      if (!isMarket(f.result)) continue;
      if (f.coin === coin) all.push(estimate(coin, amount, f.result, usdOf(coin)));
      else if (swaps[f.coin]) all.push(estimate(f.coin, swaps[f.coin]!, f.result, usdOf(f.coin), coin));
    }
    return rank(all);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- usdOf reads data
  }, [data, swaps, coin, amount]);
  const rejected = data.found.filter((f) => f.result && !isMarket(f.result) && (f.coin === coin || swaps[f.coin])) as (Found & { result: Rejected })[];

  const best = routes[0];
  const gap = best && official ? premium(best.receive, official) : null;
  const tone = gap == null ? undefined : gap > 0.01 ? "good" : gap < -0.01 ? "bad" : undefined;
  // Whole units for big sums (nobody needs the paise on ₹51,232), compact in the narrow stat cards.
  const m = (n: number) => (Math.abs(n) >= 1000 ? whole(n, cur) : money(n, cur));
  const mc = (n: number) => money(n, cur, { compact: true });
  // Exchanges within 0.5% of the best are a tie: trading and withdrawal fees matter more than that gap.
  const tied = best ? [...new Set(routes.filter((r) => r.receive >= best.receive * 0.995).map((r) => r.market.exchangeName))] : [];
  const where = clearWinner || tied.length < 2 ? best?.market.exchangeName : `${tied.slice(0, -1).join(", ")} or ${tied.at(-1)}`;
  const vsOfficial = gap == null || Math.abs(gap) < 0.005 ? "about the official rate" : `${Math.abs(gap * 100).toFixed(1)}% ${gap > 0 ? "more" : "less"} than the official rate`;
  const direct = routes.find((r) => !r.swapFrom);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start gap-4">
        <div className="flex min-w-0 flex-1 basis-80 flex-col gap-2">
          {!best ? (
            <Answer>
              No exchange has a healthy {currencyName(cur)} market for {sym} right now.
            </Answer>
          ) : (
            <Answer tone={tone}>
              {amount.toLocaleString("en-US")} {sym} → about {m(best.receive)} on {where}: {vsOfficial}.
            </Answer>
          )}
          {best && tied.length > 1 && <p className="text-sm text-ink-2">These are within 0.5% of each other, so compare their trading and withdrawal fees.</p>}
          {best?.swapFrom && (!direct || best.receive > direct.receive * 1.003 || direct.depthUse > 1) && (
            <p className="text-sm text-ink-2">
              Best route: swap {COINS[best.swapFrom].symbol} to {COINS[best.coin].symbol} on Jupiter first, then sell {COINS[best.coin].symbol}
              {direct ? `. Selling ${sym} directly gets about ${m(direct.receive)} (${m(best.receive - direct.receive)} less).` : `: no exchange has a healthy ${sym}/${cur.toUpperCase()} market.`}
            </p>
          )}
        </div>
        <ShareButton />
      </div>

      <div className="grid grid-cols-2 gap-4 card p-4 sm:grid-cols-3">
        <Stat label="At the official rate" value={official != null ? mc(official) : "—"} sub={ref ? `Coingecko: 1 ${sym} = ${m(ref)}` : undefined} />
        <Stat label="Best on an exchange" value={best ? mc(best.receive) : "—"} sub={best?.market.exchangeName} tone={tone} />
        <Stat label="Difference" value={gap != null && best ? signedPct(gap) : "—"} sub={gap != null && official ? m(best!.receive - official) : undefined} tone={tone} />
      </div>

      {routes.length > 0 && (
        <Panel title={`Where to sell (${routes.length})`} pad={false}>
          <ol className="divide-y divide-line">
            {routes.map((r, i) => {
              const vs = official ? premium(r.receive, official) : null;
              return (
                <li key={`${r.market.exchange}:${r.coin}`} className="flex flex-wrap items-start gap-x-4 gap-y-1.5 px-4 py-3">
                  <span className="num w-5 pt-0.5 text-[13px] text-ink-3">{i + 1}</span>
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="font-semibold">
                      {r.market.url ? <ExternalLink href={r.market.url}>{r.market.exchangeName}</ExternalLink> : r.market.exchangeName}{" "}
                      <span className="text-[13px] font-normal text-ink-2">
                        {r.swapFrom ? (
                          <>
                            swap {COINS[r.swapFrom].symbol} → {COINS[r.coin].symbol} on Jupiter, then sell {COINS[r.coin].symbol}
                          </>
                        ) : (
                          <>sell {COINS[r.coin].symbol}</>
                        )}
                      </span>
                    </p>
                    <p className="num text-[12px] text-ink-3">
                      {COINS[r.coin].symbol}/{cur.toUpperCase()} {money(r.market.price, cur)} · spread {r.market.spreadPct.toFixed(2)}% · {usdCompact(r.market.depthUsd)} moves it 2% · traded {ago(r.market.tradedAt)}
                    </p>
                    {r.depthUse > 1 && (
                      <Badge tone="warn" className="mt-1.5">
                        Bigger than the order book: expect a worse price
                      </Badge>
                    )}
                  </div>
                  <div className="ml-auto text-right">
                    <p className="num font-semibold">{m(r.receive)}</p>
                    {vs != null && <p className={cx("num text-[12px]", vs > 0.005 ? "text-accent" : vs < -0.005 ? "text-danger" : "text-ink-3")}>{signedPct(vs)} vs official</p>}
                  </div>
                </li>
              );
            })}
          </ol>
        </Panel>
      )}

      {rejected.length > 0 && (
        <Panel title="Left out">
          <ul className="flex flex-col gap-1 text-[13px] text-ink-2">
            {rejected.map((f) => (
              <li key={`${f.exchange}:${f.coin}`}>
                <span className="font-medium text-ink">{f.result.exchangeName}</span> {COINS[f.coin].symbol}/{cur.toUpperCase()}: {f.result.reason}.
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Notice>
        Estimates from each exchange&apos;s last price, less half its bid-ask spread, before trading fees, withdrawal fees and local tax (India, for example, deducts 1% TDS). Before you send, check that the exchange accepts {sym} on the
        Solana network. The official rate is Coingecko&apos;s price at the official exchange rate, the same one the{" "}
        <Link href={`/tools/converter?cur=${cur}`} className="underline underline-offset-2">
          Currency Converter
        </Link>{" "}
        uses.
      </Notice>

      <ShowData sources={[...data.sources, ...Object.keys(swaps).map((c) => `Jupiter quote ${sym} → ${COINS[c as CashCoin].symbol} (${amount} ${sym})`)]} />
      <p className="text-[13px] text-ink-3">
        Want to be paid in your currency instead?{" "}
        <Link href="/tools/payment-request" className="inline-flex items-center gap-1 font-medium text-ink underline underline-offset-2">
          Payment Request <ArrowRight className="size-3.5" aria-hidden />
        </Link>
      </p>
    </div>
  );
}
