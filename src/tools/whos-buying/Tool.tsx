"use client";

import Link from "next/link";
import { TokenAvatar, TokenPicker } from "@/components/TokenPicker";
import { Answer, Badge, ErrorState, ExternalLink, LoadingRows, Panel, Segmented, ShareButton, ShowData, Stat, cx } from "@/components/ui";
import { useFetch, useQueryState } from "@/lib/hooks";
import { cg, short, usd } from "@/lib/cg";
import { getToken, getTopHolders, type Holder } from "@/lib/onchain";
import { parseTrades, summarizeFlow, type FlowSummary, type WalletFlow } from "@/lib/flow";

const MIN = { "100": "$100+", "1000": "$1k+", "10000": "$10k+" } as const;
const k$ = (n: number) => (Math.abs(n) >= 10_000 ? usd(n, { compact: true }) : `$${Math.round(n).toLocaleString("en-US")}`);
const hours = (ms: number) => (ms < 3_600_000 ? `${Math.max(1, Math.round(ms / 60_000))} minutes` : `${(ms / 3_600_000).toFixed(ms < 36_000_000 ? 1 : 0)} hours`);
const time = (t: number) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export default function WhosBuying() {
  const [token, setToken] = useQueryState("token", "");
  const [min, setMin] = useQueryState("min", "1000");

  const { data, error, loading, retry } = useFetch(token ? `flow:${token}:${min}` : null, async () => {
    const [summary, raw, holders] = await Promise.all([
      getToken(token),
      cg<Parameters<typeof parseTrades>[0]>(`onchain/networks/solana/tokens/${token}/trades`, { trade_volume_in_usd_greater_than: min }),
      getTopHolders(token).catch(() => [] as Holder[]),
    ]);
    const trades = parseTrades(raw, token);
    return { token: summary, trades, flow: summarizeFlow(trades), capped: raw.data.length >= 300, holders: new Map(holders.map((h) => [h.address, h])), raw };
  });

  return (
    <div className="flex flex-col gap-5">
      <Panel>
        <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
          <label className="flex flex-col gap-1.5">
            <span className="eyebrow text-ink-2">Token</span>
            <TokenPicker value={token} onSelect={setToken} autoFocus={!token} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="eyebrow text-ink-2">Trades of at least</span>
            <Segmented value={min} onChange={setMin} options={Object.entries(MIN).map(([id, label]) => ({ id, label }))} />
          </label>
        </div>
      </Panel>

      {!token && <p className="text-sm text-ink-3">Pick a token to see who bought and sold it in the last 24 hours, wallet by wallet.</p>}
      {error && <ErrorState title="Couldn't load trades" message={error} onRetry={retry} />}
      {loading && <LoadingRows rows={6} />}
      {data && !loading && <Result d={data} min={Number(min)} />}
    </div>
  );
}

type Data = { token: Awaited<ReturnType<typeof getToken>>; flow: FlowSummary; capped: boolean; holders: Map<string, Holder>; raw: unknown };

function Result({ d, min }: { d: Data; min: number }) {
  const { flow: f, token: t } = d;
  if (f.trades === 0)
    return (
      <Answer>
        No {t.symbol} trades of {k$(min)} or more in the last 24 hours. Try a smaller trade size.
      </Answer>
    );
  const span = f.from != null && f.to != null ? Math.max(f.to - f.from, 60_000) : 0;
  const holderSells = f.distributors.filter((w) => d.holders.has(w.wallet));
  const holderBuys = f.accumulators.filter((w) => d.holders.has(w.wallet));
  const buyShare = f.bought / (f.bought + f.sold || 1);
  const tone = buyShare >= 0.55 ? "good" : buyShare <= 0.45 ? "bad" : undefined;
  const whale = f.buckets.find((b) => b.id === "whale")!;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start gap-4">
        <TokenAvatar src={t.image} symbol={t.symbol} size={40} />
        <div className="min-w-0 flex-1 basis-72">
          <Answer tone={tone}>
            {d.capped ? `Over the last ${hours(span)}` : "In the last 24 hours"}, trades of {k$(min)}+ bought {k$(f.bought)} and sold {k$(f.sold)} of {t.symbol}:{" "}
            {Math.abs(f.net) < (f.bought + f.sold) * 0.05 ? "roughly even." : f.net > 0 ? `${k$(f.net)} more buying than selling.` : `${k$(-f.net)} more selling than buying.`}
            {holderSells.length > 0 && ` ${holderSells.length} of the top holders sold.`}
          </Answer>
        </div>
        <ShareButton />
      </div>

      <div className="card grid grid-cols-2 gap-4 p-4 sm:grid-cols-4">
        <Stat label="Bought" value={k$(f.bought)} tone="good" sub={`${f.buyers} wallets`} />
        <Stat label="Sold" value={k$(f.sold)} tone="bad" sub={`${f.sellers} wallets`} />
        <Stat label="Net flow" value={`${f.net >= 0 ? "+" : "−"}${k$(Math.abs(f.net))}`} tone={f.net >= 0 ? "good" : "bad"} sub={`${f.trades} trades`} />
        <Stat
          label="Whales ($10k+)"
          value={whale.trades ? `${whale.bought >= whale.sold ? "Buying" : "Selling"}` : "None"}
          tone={whale.trades ? (whale.bought >= whale.sold ? "good" : "bad") : undefined}
          sub={whale.trades ? `${k$(whale.bought)} in · ${k$(whale.sold)} out` : "no trades that large"}
        />
      </div>

      <Panel title="Buying vs selling, by trade size">
        <div className="flex flex-col gap-3">
          {f.buckets
            .filter((b) => b.max > min)
            .map((b) => {
              const total = b.bought + b.sold;
              const share = total ? (b.bought / total) * 100 : 50;
              return (
                <div key={b.id} className="grid grid-cols-[7rem_1fr] items-center gap-3 text-sm sm:grid-cols-[9rem_1fr_11rem]">
                  <span className="font-medium">{b.label}</span>
                  <div className="flex h-5 overflow-hidden rounded-md border-2 border-edge bg-sunken" title={`${share.toFixed(0)}% buying`}>
                    {total > 0 && (
                      <>
                        <div className="bg-accent" style={{ width: `${share}%` }} />
                        <div className="border-l-2 border-paper bg-danger" style={{ width: `${100 - share}%` }} />
                      </>
                    )}
                  </div>
                  <span className="num col-span-2 text-[12px] text-ink-2 sm:col-span-1 sm:text-right">
                    {total ? `${k$(b.bought)} in · ${k$(b.sold)} out` : "no trades"}
                  </span>
                </div>
              );
            })}
          <p className="flex gap-4 text-[12px] text-ink-3">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm bg-accent" aria-hidden /> Buying
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm bg-danger" aria-hidden /> Selling
            </span>
          </p>
        </div>
      </Panel>

      <div className="grid gap-5 lg:grid-cols-2">
        <WalletList title="Biggest net buyers" list={f.accumulators} holders={d.holders} empty="Nobody was a net buyer." />
        <WalletList title="Biggest net sellers" list={f.distributors} holders={d.holders} empty="Nobody was a net seller." />
      </div>

      {(holderBuys.length > 0 || holderSells.length > 0) && (
        <p className="text-sm text-ink-2">
          Top-holder activity: {holderBuys.length} bought more, {holderSells.length} sold. Exchanges and pools often sit among top holders, so check the labels.
        </p>
      )}

      <Panel pad={false} title="Largest trades">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-line text-left text-[12px] text-ink-3">
                <th className="py-2 pl-4 font-medium">Time</th>
                <th className="py-2 pl-3 font-medium">Side</th>
                <th className="py-2 pl-3 text-right font-medium">Value</th>
                <th className="py-2 pl-3 font-medium">Wallet</th>
                <th className="py-2 pr-4 pl-3 font-medium">Where</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {f.biggest.slice(0, 15).map((tr) => (
                <tr key={tr.tx + tr.wallet}>
                  <td className="num py-2 pl-4 text-ink-2">{time(tr.at)}</td>
                  <td className="py-2 pl-3">
                    <Badge tone={tr.side === "buy" ? "good" : "bad"}>{tr.side}</Badge>
                  </td>
                  <td className="num py-2 pl-3 text-right font-semibold">{k$(tr.usd)}</td>
                  <td className="py-2 pl-3">
                    <WalletLink w={tr.wallet} holder={d.holders.get(tr.wallet)} />
                  </td>
                  <td className="py-2 pr-4 pl-3 text-ink-3">
                    <ExternalLink href={`https://solscan.io/tx/${tr.tx}`}>{tr.dex || "tx"}</ExternalLink>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <p className="text-[12px] text-ink-3">
        Coingecko returns up to 300 of the most recent trades from the last 24 hours, across every pool for this token, so for busy tokens the window is shorter than a day.
        A wallet here is the one that signed the swap; bots and aggregators can trade for many people.
      </p>
      <ShowData sources={[`/onchain/networks/solana/tokens/${t.address}/trades?trade_volume_in_usd_greater_than=${min}`, `/onchain/networks/solana/tokens/${t.address}/top_holders`]} raw={d.raw} />
    </div>
  );
}

function WalletLink({ w, holder }: { w: string; holder?: Holder }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <Link href={`/tools/wallet-xray?wallet=${w}`} className="num text-ink underline decoration-line-strong underline-offset-2 hover:decoration-ink">
        {short(w)}
      </Link>
      {holder && <Badge tone="warn">{holder.label ? holder.label : `#${holder.rank} holder`}</Badge>}
    </span>
  );
}

function WalletList({ title, list, holders, empty }: { title: string; list: WalletFlow[]; holders: Map<string, Holder>; empty: string }) {
  return (
    <Panel pad={false} title={title}>
      {list.length === 0 ? (
        <p className="p-4 text-sm text-ink-3">{empty}</p>
      ) : (
        <ul className="divide-y divide-line">
          {list.slice(0, 8).map((w) => (
            <li key={w.wallet} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <div className="min-w-0 flex-1">
                <WalletLink w={w.wallet} holder={holders.get(w.wallet)} />
                <p className="num text-[12px] text-ink-3">
                  {w.trades} trade{w.trades === 1 ? "" : "s"} · in {k$(w.bought)} · out {k$(w.sold)}
                </p>
              </div>
              <span className={cx("num font-semibold", w.net >= 0 ? "text-accent" : "text-danger")}>
                {w.net >= 0 ? "+" : "−"}
                {k$(Math.abs(w.net))}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
