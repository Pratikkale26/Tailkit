"use client";

import { useState } from "react";
import Link from "next/link";
import { useConnection } from "@solana/wallet-adapter-react";
import { RotateCw } from "lucide-react";
import { TokenAvatar } from "@/components/TokenPicker";
import { Answer, Badge, Button, ErrorState, LoadingRows, Panel, Segmented, ShowData, Stat, cx } from "@/components/ui";
import { useFetch, useQueryState } from "@/lib/hooks";
import { ago, cg, pct, short, usd } from "@/lib/cg";
import { isSuspiciousPool } from "@/lib/onchain";
import { getAuthorities } from "@/lib/authority";
import { knownIssuer as known } from "@/lib/known-tokens";
import { parseTrending, pickMovers, type MarketCoin, type Mover, type TrendWindow } from "@/lib/pulse";

const WINDOWS = { m5: "5m", h1: "1h", h6: "6h", h24: "24h" } as const;
const k$ = (n: number) => (n >= 10_000 ? usd(n, { compact: true }) : `$${Math.round(n).toLocaleString("en-US")}`);
const move = (n: number) => (n >= 0 ? `up ${pct(n)}` : `down ${pct(-n)}`);
const price = (n: number) => (n >= 1 ? usd(n) : `$${n.toPrecision(3)}`);

type Global = { data: { total_market_cap: { usd: number }; market_cap_change_percentage_24h_usd: number; market_cap_percentage: Record<string, number> } };

export default function Pulse() {
  const { connection } = useConnection();
  const [win, setWin] = useQueryState("window", "h1");
  const [tick, setTick] = useState(0);
  const duration = win === "h24" ? "24h" : win === "h6" ? "6h" : win === "m5" ? "5m" : "1h";

  const trending = useFetch(`trend:${duration}:${tick}`, async () => {
    const r = await cg<Parameters<typeof parseTrending>[0]>("onchain/networks/solana/trending_pools", { include: "base_token,dex", duration });
    const rows = parseTrending(r);
    const auth = await getAuthorities(connection, rows.map((x) => x.token.address));
    return { rows, auth, at: Date.now() };
  });

  const market = useFetch(`market:${tick}`, async () => {
    const [coins, global] = await Promise.all([
      cg<MarketCoin[]>("coins/markets", { vs_currency: "usd", category: "solana-ecosystem", order: "market_cap_desc", per_page: 250, price_change_percentage: "24h,7d" }),
      cg<Global>("global").catch(() => null),
    ]);
    return { coins, global: global?.data ?? null, movers: pickMovers(coins) };
  });

  const sol = market.data?.coins.find((c) => c.id === "solana");
  const hottest = trending.data?.rows[0];

  return (
    <div className="flex flex-col gap-5">
      {market.data && sol && (
        <Answer tone={(sol.price_change_percentage_24h_in_currency ?? 0) >= 0 ? "good" : "bad"}>
          SOL is {usd(sol.current_price ?? 0)}, {move(sol.price_change_percentage_24h_in_currency ?? 0)} today
          {market.data.global ? `, and the whole crypto market is ${move(market.data.global.market_cap_change_percentage_24h_usd)}` : ""}.
          {hottest ? ` Hottest pool on Solana right now: ${hottest.token.symbol}.` : ""}
        </Answer>
      )}

      {market.data && (
        <div className="card grid grid-cols-2 gap-4 p-4 sm:grid-cols-4">
          <Stat label="SOL price" value={usd(sol?.current_price ?? 0)} sub={`${pct(sol?.price_change_percentage_24h_in_currency ?? 0)} 24h`} tone={(sol?.price_change_percentage_24h_in_currency ?? 0) >= 0 ? "good" : "bad"} />
          <Stat
            label="Crypto market cap"
            value={market.data.global ? usd(market.data.global.total_market_cap.usd, { compact: true }) : "—"}
            sub={market.data.global ? `${pct(market.data.global.market_cap_change_percentage_24h_usd)} 24h` : undefined}
          />
          <Stat label="SOL dominance" value={market.data.global?.market_cap_percentage.sol != null ? `${market.data.global.market_cap_percentage.sol.toFixed(2)}%` : "—"} sub="of all crypto" />
          <Stat
            label="Solana coins up today"
            value={`${market.data.coins.filter((c) => (c.price_change_percentage_24h_in_currency ?? 0) > 0).length}/${market.data.coins.filter((c) => c.price_change_percentage_24h_in_currency != null).length}`}
            sub="top 250 by market cap"
          />
        </div>
      )}

      <Panel
        pad={false}
        title="Trending pools on Solana"
        action={
          <div className="flex items-center gap-2">
            <Segmented size="sm" value={win} onChange={(v) => setWin(v)} options={Object.entries(WINDOWS).map(([id, label]) => ({ id: id as TrendWindow, label }))} />
            <Button size="sm" variant="ghost" onClick={() => setTick((t) => t + 1)} loading={trending.loading || market.loading} aria-label="Refresh">
              <RotateCw className="size-3.5" aria-hidden />
            </Button>
          </div>
        }
      >
        {trending.error && (
          <div className="p-4">
            <ErrorState title="Couldn't load trending pools" message={trending.error} onRetry={trending.retry} />
          </div>
        )}
        {trending.loading && !trending.data && (
          <div className="p-4">
            <LoadingRows rows={6} />
          </div>
        )}
        {trending.data && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-[12px] text-ink-3">
                  <th className="w-10 py-2 pl-4 font-medium">#</th>
                  <th className="py-2 font-medium">Token</th>
                  <th className="py-2 pl-3 text-right font-medium">{WINDOWS[win as TrendWindow]}</th>
                  <th className="py-2 pl-3 text-right font-medium">Vol 24h</th>
                  <th className="py-2 pl-3 text-right font-medium">Liquidity</th>
                  <th className="py-2 pl-3 text-right font-medium whitespace-nowrap">Buyers / sellers 24h</th>
                  <th className="py-2 pl-3 font-medium">Safety</th>
                  <th className="py-2 pr-4 pl-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {trending.data.rows.map((r, i) => {
                  const a = trending.data!.auth.get(r.token.address);
                  const ch = r.change[win as TrendWindow];
                  const sus = isSuspiciousPool({ reserveUsd: r.reserveUsd, volume24h: r.volume24h, createdAt: r.createdAt });
                  const young = r.createdAt && trending.data!.at - Date.parse(r.createdAt) < 86_400_000;
                  const dump = r.sellers24h > 0 && r.buyers24h / r.sellers24h < 0.5;
                  return (
                    <tr key={r.pool} className="align-top">
                      <td className="num py-2.5 pl-4 text-ink-3">{i + 1}</td>
                      <td className="py-2.5">
                        <div className="flex items-center gap-2.5">
                          <TokenAvatar src={r.token.image} symbol={r.token.symbol} size={26} />
                          <div className="min-w-0">
                            <p className="max-w-44 truncate font-medium">{r.token.symbol}</p>
                            <p className="truncate text-[12px] text-ink-3">
                              {r.name} · {r.dex} · {ago(r.createdAt)} old
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className={cx("num py-2.5 pl-3 text-right font-semibold", ch < 0 ? "text-danger" : "text-accent")}>{pct(ch)}</td>
                      <td className="num py-2.5 pl-3 text-right">{k$(r.volume24h)}</td>
                      <td className="num py-2.5 pl-3 text-right">{k$(r.reserveUsd)}</td>
                      <td className="num py-2.5 pl-3 text-right whitespace-nowrap text-ink-2">
                        {r.buyers24h.toLocaleString()} / {r.sellers24h.toLocaleString()}
                      </td>
                      <td className="py-2.5 pl-3">
                        <div className="flex max-w-56 flex-wrap gap-1">
                          {known(r.token.address) ? (
                            <Badge>{known(r.token.address)!.kind === "lst" ? "Liquid staking" : `Issued by ${known(r.token.address)!.issuer}`}</Badge>
                          ) : a ? (
                            a.mint && a.freeze ? (
                              <Badge tone="good">Authorities revoked</Badge>
                            ) : (
                              <>
                                {!a.mint && <Badge tone="bad">Can mint</Badge>}
                                {!a.freeze && <Badge tone="bad">Can freeze</Badge>}
                              </>
                            )
                          ) : (
                            <Badge>Unchecked</Badge>
                          )}
                          {sus && <Badge tone="warn">Overstated liquidity</Badge>}
                          {young && <Badge tone="warn">Under 1 day old</Badge>}
                          {dump && <Badge tone="warn">More sellers</Badge>}
                        </div>
                      </td>
                      <td className="py-2.5 pr-4 pl-3 whitespace-nowrap">
                        <Link href={`/tools/token-check?token=${r.token.address}`} className="text-[13px] font-medium text-ink underline underline-offset-2">
                          Check
                        </Link>
                        <Link href={`/tools/whos-buying?token=${r.token.address}`} className="ml-3 text-[13px] text-ink-2 underline underline-offset-2 hover:text-ink">
                          Who&apos;s buying
                        </Link>
                        <p className="num mt-0.5 text-[11px] text-ink-3">{short(r.token.address)}</p>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {market.error && <ErrorState title="Couldn't load Solana market movers" message={market.error} onRetry={market.retry} />}
      {market.loading && !market.data && <LoadingRows rows={4} />}
      {market.data && (
        <div className="grid gap-5 lg:grid-cols-2">
          <MoverList title="Top gainers today" movers={market.data.movers.gainers} />
          <MoverList title="Top losers today" movers={market.data.movers.losers} />
        </div>
      )}

      <p className="text-[12px] text-ink-3">
        Trending is Coingecko&apos;s ranking of Solana pools by recent activity. Gainers and losers are Solana ecosystem coins worth at least $10M with $500k traded in the last 24h,
        stablecoins and staked SOL left out. Trending isn&apos;t a recommendation: most fast movers fall back.
      </p>
      <ShowData
        sources={[
          `/onchain/networks/solana/trending_pools?include=base_token,dex&duration=${duration}`,
          "/coins/markets?vs_currency=usd&category=solana-ecosystem&per_page=250&price_change_percentage=24h,7d",
          "/global",
          "RPC getMultipleAccounts (mint & freeze authority)",
        ]}
      />
    </div>
  );
}

function MoverList({ title, movers }: { title: string; movers: Mover[] }) {
  return (
    <Panel pad={false} title={title}>
      {movers.length === 0 ? (
        <p className="p-4 text-sm text-ink-3">None today.</p>
      ) : (
        <ul className="divide-y divide-line">
          {movers.map((m) => (
            <li key={m.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <TokenAvatar src={m.image} symbol={m.symbol} size={24} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{m.symbol}</p>
                <p className="truncate text-[12px] text-ink-3">
                  {m.name} · mcap {usd(m.marketCap, { compact: true })}
                </p>
              </div>
              <div className="text-right">
                <p className={cx("num font-semibold", m.change24h < 0 ? "text-danger" : "text-accent")}>{pct(m.change24h)}</p>
                <p className="num text-[12px] text-ink-3">{price(m.price)}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
