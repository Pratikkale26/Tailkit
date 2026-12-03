"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Search } from "lucide-react";
import { TokenAvatar } from "@/components/TokenPicker";
import { LineChart } from "@/components/LineChart";
import { Answer, Badge, CopyButton, EmptyState, ErrorState, LoadingRows, Notice, Panel, Segmented, ShareButton, ShowData, Skeleton, Stat, cx } from "@/components/ui";
import { useFetch, useQueryState } from "@/lib/hooks";
import { cg, num, pct, short, usd } from "@/lib/cg";
import { getTokenPools, mainPool } from "@/lib/onchain";
import { getRwaChart, getSolanaListings, listRwas, usMarket, type RwaType, type SolanaListing } from "@/lib/rwa";

const THIN = 10_000; // below this, a "premium" is mostly noise from an illiquid pool

const fmtPrem = (p: number | null) => (p == null ? "—" : `${p > 0 ? "+" : ""}${p.toFixed(2)}%`);
const premTone = (l: SolanaListing) =>
  l.premiumPct == null || (l.liquidityUsd ?? 0) < THIN ? "text-ink-3" : Math.abs(l.premiumPct) < 0.5 ? "text-ink-2" : l.premiumPct > 0 ? "text-danger" : "text-accent";

export default function TokenizedStocks() {
  const [id, setId] = useQueryState("id");
  return id ? <Detail id={id} onBack={() => setId("")} /> : <List onPick={setId} />;
}

/* ---------------------------------- List ---------------------------------- */

function List({ onPick }: { onPick: (id: string) => void }) {
  const [type, setType] = useQueryState("type", "stock");
  const [q, setQ] = useState("");
  const [now] = useState(() => Date.now());
  const market = usMarket(now);
  const t = (["stock", "etf", "commodity"].includes(type) ? type : "stock") as RwaType;
  const { data, error, loading, retry } = useFetch(`rwas:${t}`, () => listRwas(t, 30));
  const rows = (data ?? []).filter((r) => !q || r.name.toLowerCase().includes(q.toLowerCase()) || r.symbol.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          value={t}
          onChange={setType}
          options={[
            { id: "stock", label: "Stocks" },
            { id: "etf", label: "ETFs" },
            { id: "commodity", label: "Commodities" },
          ]}
        />
        <div className="relative w-full sm:w-56">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-3" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter, e.g. NVDA" aria-label="Filter" className="h-10 w-full rounded-md border border-line-strong bg-surface pr-2 pl-8 text-sm outline-none focus:border-accent" />
        </div>
        <Badge tone={market.open ? "good" : "warn"} className="sm:ml-auto">
          {market.label}
        </Badge>
      </div>
      {!market.open && t !== "commodity" && (
        <Notice tone="neutral">The real market is closed, so tokenized prices are drifting on their own. Premiums and discounts are usually widest now, and spreads thinnest when it reopens.</Notice>
      )}
      {error && <ErrorState title="Couldn't load tokenized assets" message={error} onRetry={retry} />}
      {loading && <LoadingRows rows={8} />}
      {data && rows.length === 0 && <EmptyState title="Nothing matches" />}
      {rows.length > 0 && (
        <Panel pad={false}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-[12px] text-ink-3">
                  <th className="py-2 pl-4 font-medium">Asset</th>
                  <th className="py-2 pl-3 text-right font-medium">Reference price</th>
                  <th className="py-2 pl-3 text-right font-medium">24h</th>
                  <th className="py-2 pl-3 text-right font-medium">Tokenized mkt cap</th>
                  <th className="py-2 pl-3 font-medium">Best on Solana</th>
                  <th className="py-2 pr-4 pl-3 text-right font-medium">Premium</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => (
                  <tr key={r.id} onClick={() => onPick(r.id)} className="cursor-pointer hover:bg-sunken">
                    <td className="py-2.5 pl-4">
                      <button className="flex items-center gap-2.5 text-left" onClick={() => onPick(r.id)}>
                        <TokenAvatar src={r.image} symbol={r.symbol} size={26} />
                        <span>
                          <span className="font-medium">{r.symbol}</span> <span className="text-ink-3">{r.name}</span>
                        </span>
                      </button>
                    </td>
                    <td className="num py-2.5 pl-3 text-right">{usd(r.price)}</td>
                    <td className={cx("num py-2.5 pl-3 text-right", r.change24h < 0 ? "text-danger" : "text-accent")}>{pct(r.change24h)}</td>
                    <td className="num py-2.5 pl-3 text-right text-ink-2">{usd(r.marketCap, { compact: true })}</td>
                    <BestOnSolana id={r.id} />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
      <p className="text-[12px] text-ink-3">Reference price is Coingecko&apos;s volume-weighted price across all tokenized versions of the asset. Premium compares the most liquid Solana token with it.</p>
      <ShowData sources={[`/rwas/markets?asset_type=${t}&order=market_cap_desc`, "/rwas/{id}?tokens=true", "/onchain/networks/solana/tokens/multi/{mints}"]} />
    </div>
  );
}

function BestOnSolana({ id }: { id: string }) {
  const { data, error } = useFetch(`rwa:${id}`, () => getSolanaListings(id));
  if (error) return <td colSpan={2} className="py-2.5 pr-4 pl-3 text-[12px] text-ink-3">—</td>;
  if (!data)
    return (
      <td colSpan={2} className="py-2.5 pr-4 pl-3">
        <Skeleton className="h-4 w-32" />
      </td>
    );
  const best = data.listings.find((l) => l.price != null);
  if (!best) return <td colSpan={2} className="py-2.5 pr-4 pl-3 text-[12px] text-ink-3">Not on Solana</td>;
  return (
    <>
      <td className="py-2.5 pl-3">
        <span className="font-medium">{best.symbol}</span>{" "}
        <span className="num text-[12px] text-ink-3">{best.liquidityUsd != null ? `${usd(best.liquidityUsd, { compact: true })} liq` : ""}</span>
        {data.listings.length > 1 && <span className="text-[12px] text-ink-3"> · +{data.listings.length - 1} more</span>}
      </td>
      <td className={cx("num py-2.5 pr-4 pl-3 text-right", premTone(best))}>{fmtPrem(best.premiumPct)}</td>
    </>
  );
}

/* --------------------------------- Detail --------------------------------- */

async function loadDetail(id: string) {
  const [d, chart] = await Promise.all([getSolanaListings(id), getRwaChart(id, 30)]);
  const top = d.listings.find((l) => l.price != null && (l.liquidityUsd ?? 0) >= THIN) ?? d.listings.find((l) => l.price != null);
  let solChart: { t: number; v: number }[] = [];
  if (top) {
    try {
      const pool = mainPool(await getTokenPools(top.mint));
      if (pool) {
        const r = await cg<{ data: { attributes: { ohlcv_list: number[][] } } }>(`onchain/networks/solana/pools/${pool.address}/ohlcv/hour`, { limit: 720, currency: "usd", token: top.mint });
        solChart = (r.data.attributes.ohlcv_list ?? []).map((c) => ({ t: c[0] * 1000, v: num(c[4]) })).filter((x) => x.v > 0).sort((a, b) => a.t - b.t);
      }
    } catch {
      // chart is optional
    }
  }
  return { ...d, chart, top, solChart };
}

function Detail({ id, onBack }: { id: string; onBack: () => void }) {
  const [now] = useState(() => Date.now());
  const market = usMarket(now);
  const { data, error, loading, retry } = useFetch(`rwad:${id}`, () => loadDetail(id));

  return (
    <div className="flex flex-col gap-5">
      <button onClick={onBack} className="inline-flex items-center gap-1.5 self-start text-sm text-ink-2 hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> All assets
      </button>
      {loading && <LoadingRows rows={6} />}
      {error && <ErrorState title="Couldn't load this asset" message={error} onRetry={retry} />}
      {data && (
        <>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <TokenAvatar src={data.image} symbol={data.symbol} size={40} />
              <div>
                <p className="text-lg font-semibold">
                  {data.symbol} <span className="font-normal text-ink-3">{data.name}</span>
                </p>
                <Badge tone={market.open ? "good" : "warn"}>{market.label}</Badge>
              </div>
            </div>
            <ShareButton />
          </div>

          {data.top ? (
            <Answer tone={data.top.premiumPct == null || Math.abs(data.top.premiumPct) < 0.5 ? undefined : data.top.premiumPct > 0 ? "bad" : "good"}>
              {data.top.premiumPct == null
                ? `${data.top.symbol} has no live price on Solana right now.`
                : Math.abs(data.top.premiumPct) < 0.5
                  ? `${data.top.symbol} on Solana trades in line with the reference price (${fmtPrem(data.top.premiumPct)}).`
                  : `${data.top.symbol} on Solana is ${Math.abs(data.top.premiumPct).toFixed(2)}% ${data.top.premiumPct > 0 ? "more expensive" : "cheaper"} than the reference price.`}
            </Answer>
          ) : (
            <Answer>{data.symbol} has no tokenized version on Solana that Coingecko tracks.</Answer>
          )}

          <div className="grid grid-cols-2 gap-4 rounded-lg border border-line bg-surface p-4 sm:grid-cols-4">
            <Stat label="Reference price" value={usd(data.ref)} sub={`${pct(data.change24h)} 24h`} />
            <Stat label="24h range" value={`${usd(data.low24h)} – ${usd(data.high24h)}`} />
            <Stat label="On Solana" value={data.top?.price != null ? usd(data.top.price) : "—"} sub={data.top?.symbol} />
            <Stat label="Solana tokens" value={data.listings.length} sub={`${data.listings.filter((l) => (l.liquidityUsd ?? 0) >= THIN).length} with real liquidity`} />
          </div>

          {data.listings.length > 0 && (
            <Panel title="Every version on Solana" pad={false}>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-sm">
                  <thead>
                    <tr className="border-b border-line text-left text-[12px] text-ink-3">
                      <th className="py-2 pl-4 font-medium">Token</th>
                      <th className="py-2 pl-3 font-medium">Issuer</th>
                      <th className="py-2 pl-3 text-right font-medium">Price</th>
                      <th className="py-2 pl-3 text-right font-medium">vs reference</th>
                      <th className="py-2 pl-3 text-right font-medium">Liquidity</th>
                      <th className="py-2 pl-3 text-right font-medium">Vol 24h</th>
                      <th className="py-2 pr-4 pl-3" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {data.listings.map((l) => (
                      <tr key={l.mint}>
                        <td className="py-2.5 pl-4">
                          <p className="font-medium">{l.symbol}</p>
                          <p className="num flex items-center text-[11px] text-ink-3">
                            {short(l.mint)}
                            <CopyButton text={l.mint} label="mint" className="ml-1" />
                          </p>
                        </td>
                        <td className="py-2.5 pl-3 text-ink-2">{l.issuer}</td>
                        <td className="num py-2.5 pl-3 text-right">{l.price != null ? usd(l.price) : "—"}</td>
                        <td className={cx("num py-2.5 pl-3 text-right", premTone(l))}>
                          {fmtPrem(l.premiumPct)}
                          {(l.liquidityUsd ?? 0) < THIN && l.price != null && <span className="block text-[11px] text-ink-3">thin, unreliable</span>}
                        </td>
                        <td className="num py-2.5 pl-3 text-right">{l.liquidityUsd != null ? usd(l.liquidityUsd, { compact: true }) : "—"}</td>
                        <td className="num py-2.5 pl-3 text-right text-ink-2">{l.volume24h != null ? usd(l.volume24h, { compact: true }) : "—"}</td>
                        <td className="py-2.5 pr-4 pl-3 text-right whitespace-nowrap">
                          <Link href={`/tools/can-i-sell?token=${l.mint}&amount=1000`} className="text-[13px] text-ink-2 underline underline-offset-2 hover:text-ink">
                            Exit cost
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}

          {data.chart.length > 1 && (
            <Panel title="Last 30 days">
              <LineChart
                series={[
                  { id: "ref", label: "Reference", points: data.chart, tone: "ink" as const, dash: "6 4" },
                  ...(data.top && data.solChart.length > 1 ? [{ id: "sol", label: data.top.symbol, points: data.solChart, tone: "primary" as const }] : []),
                ].reverse()}
                format={(v) => usd(v).replace(/\.\d+$/, "")}
                ariaLabel={`${data.symbol} reference price and Solana price over 30 days`}
              />
              <p className="mt-2 text-[12px] text-ink-3">Hourly. Where the lines separate, the Solana token traded away from the rest of the market, often over weekends. Market hours shown ignore US holidays.</p>
            </Panel>
          )}

          <Notice tone="neutral">
            Tokenized stocks track the share price but aren&apos;t the same as owning the share: you rely on the issuer, and some aren&apos;t available in every country. Check the issuer&apos;s terms.
          </Notice>
          <ShowData sources={[`/rwas/${id}?tokens=true&tokenized_market_data=true`, `/rwas/${id}/market_chart?days=30`, "/onchain/networks/solana/tokens/multi/{mints}", "/onchain/networks/solana/pools/{pool}/ohlcv/hour"]} />
        </>
      )}
    </div>
  );
}
