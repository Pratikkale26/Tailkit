"use client";

import { useState } from "react";
import { AlertOctagon, Layers } from "lucide-react";
import { SAMPLE_WALLETS, WalletInput } from "@/components/WalletInput";
import { Answer, Badge, ErrorState, ExternalLink, LoadingRows, Notice, Panel, ShareButton, ShowData, Stat, cx } from "@/components/ui";
import { useFetch, useQueryState } from "@/lib/hooks";
import { cg, isSolAddress, num, pct, usd } from "@/lib/cg";
import { classifyNft, matchCollections, parseAssets, type CgNft, type DasAsset, type Nft, type Verdict } from "@/lib/nft";

type CgNftDetail = {
  id: string;
  name: string;
  image?: { small?: string };
  floor_price?: { native_currency?: number; usd?: number };
  floor_price_in_usd_24h_percentage_change?: number;
  volume_24h?: { usd?: number };
  number_of_unique_addresses?: number;
};

type Valued = { id: string; name: string; image?: string; count: number; floorSol: number; floorUsd: number; change24h: number | null; volume24h: number; holders: number };

async function getAssets(owner: string): Promise<{ items: DasAsset[]; total: number }> {
  const res = await fetch("/api/rpc", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getAssetsByOwner", params: { ownerAddress: owner, page: 1, limit: 1000, displayOptions: { showCollectionMetadata: true } } }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.error) throw new Error(body.error?.message ?? body.error ?? `RPC returned ${res.status}`);
  return { items: body.result?.items ?? [], total: body.result?.total ?? 0 };
}

const sol = (n: number) => `${n >= 100 ? n.toLocaleString("en-US", { maximumFractionDigits: 0 }) : n.toFixed(2)} SOL`;

export default function NftCheck() {
  const [wallet, setWallet] = useQueryState("wallet", "");
  const valid = isSolAddress(wallet);

  const { data, error, loading, retry } = useFetch(valid ? `nfts:${wallet}` : null, async () => {
    const [{ items, total }, list] = await Promise.all([getAssets(wallet), cg<CgNft[]>("nfts/list", { asset_platform_id: "solana", per_page: 250 })]);
    const nfts = parseAssets(items);
    const verdicts = new Map(nfts.map((n) => [n.id, classifyNft(n)]));
    const matches = matchCollections(nfts, list);
    const details = await Promise.all(matches.slice(0, 20).map((m) => cg<CgNftDetail>(`nfts/${m.cg.id}`).catch(() => null)));
    const valued: Valued[] = matches
      .slice(0, 20)
      .map((m, i): Valued | null => {
        const d = details[i];
        if (!d?.floor_price) return null;
        return {
          id: m.cg.id,
          name: d.name || m.cg.name,
          image: d.image?.small,
          count: m.items.length,
          floorSol: num(d.floor_price.native_currency),
          floorUsd: num(d.floor_price.usd),
          change24h: d.floor_price_in_usd_24h_percentage_change ?? null,
          volume24h: num(d.volume_24h?.usd),
          holders: num(d.number_of_unique_addresses),
        };
      })
      .filter((v): v is Valued => v !== null)
      .sort((a, b) => b.floorUsd * b.count - a.floorUsd * a.count);
    return { nfts, verdicts, valued, total, matchedIds: new Set(matches.flatMap((m) => m.items.map((n) => n.id))) };
  });

  return (
    <div className="flex flex-col gap-5">
      <WalletInput key={wallet} value={wallet} onSubmit={setWallet} cta="Check NFTs" sample={SAMPLE_WALLETS.collector} />
      {wallet && !valid && <ErrorState title="That isn't a Solana address" />}
      {error && <ErrorState title="Couldn't load this wallet's NFTs" message={error} onRetry={retry} />}
      {loading && <LoadingRows rows={6} />}
      {data && !loading && <Result d={data} wallet={wallet} />}
    </div>
  );
}

type Data = { nfts: Nft[]; verdicts: Map<string, Verdict>; valued: Valued[]; total: number; matchedIds: Set<string> };

function Result({ d, wallet }: { d: Data; wallet: string }) {
  const of = (k: Verdict["kind"]) => d.nfts.filter((n) => d.verdicts.get(n.id)?.kind === k);
  const scams = of("scam");
  const suspicious = of("suspicious");
  const positions = of("position");
  const other = d.nfts.filter((n) => !d.matchedIds.has(n.id) && ["ok"].includes(d.verdicts.get(n.id)?.kind ?? ""));
  const floorSol = d.valued.reduce((s, v) => s + v.floorSol * v.count, 0);
  const floorUsd = d.valued.reduce((s, v) => s + v.floorUsd * v.count, 0);
  const valuedCount = d.valued.reduce((s, v) => s + v.count, 0);

  if (d.nfts.length === 0) return <Answer>This wallet holds no NFTs.</Answer>;

  const parts = [
    valuedCount ? `${valuedCount} from collections Coingecko tracks, worth about ${sol(floorSol)} (${usd(floorUsd)}) at today's floor` : "None are in a collection Coingecko tracks",
    scams.length ? `${scams.length} ${scams.length === 1 ? "is a scam airdrop" : "are scam airdrops"}` : "",
    positions.length ? `${positions.length} ${positions.length === 1 ? "is a liquidity position" : "are liquidity positions"}` : "",
  ].filter(Boolean);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-1 basis-72">
          <Answer tone={scams.length > d.nfts.length / 2 ? "bad" : valuedCount ? "good" : undefined}>
            {d.nfts.length} NFTs. {parts.join(". ")}.
          </Answer>
        </div>
        <ShareButton />
      </div>

      <div className="card grid grid-cols-2 gap-4 p-4 sm:grid-cols-4">
        <Stat label="NFTs" value={d.nfts.length} sub={d.total > d.nfts.length ? `first ${d.nfts.length} of ${d.total}` : "in this wallet"} />
        <Stat label="Floor value" value={valuedCount ? sol(floorSol) : "—"} sub={valuedCount ? usd(floorUsd) : "nothing tracked"} tone={valuedCount ? "good" : undefined} />
        <Stat label="Scam airdrops" value={scams.length} tone={scams.length ? "bad" : undefined} sub={suspicious.length ? `+${suspicious.length} suspicious` : "phishing bait"} />
        <Stat label="Positions" value={positions.length} sub="DeFi liquidity NFTs" />
      </div>

      {scams.length > 0 && (
        <Notice tone="bad">
          <strong>Never visit the websites these NFTs mention or sign anything they ask for.</strong> Scam NFTs are dropped into wallets for free to lure you to a site that
          drains your wallet. Holding them is harmless; you can hide them in your wallet app.
        </Notice>
      )}

      {d.valued.length > 0 && (
        <Panel pad={false} title="Valued at floor price">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-[12px] text-ink-3">
                  <th className="py-2 pl-4 font-medium">Collection</th>
                  <th className="py-2 pl-3 text-right font-medium">Held</th>
                  <th className="py-2 pl-3 text-right font-medium">Floor</th>
                  <th className="py-2 pl-3 text-right font-medium">24h</th>
                  <th className="py-2 pl-3 text-right font-medium">Volume 24h</th>
                  <th className="py-2 pr-4 pl-3 text-right font-medium">Your value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {d.valued.map((v) => (
                  <tr key={v.id}>
                    <td className="py-2.5 pl-4">
                      <div className="flex items-center gap-2.5">
                        {/* eslint-disable-next-line @next/next/no-img-element -- Coingecko collection images */}
                        {v.image ? <img src={v.image} alt="" className="size-8 rounded-md border-[1.5px] border-edge object-cover" /> : <Layers className="size-6 text-ink-3" />}
                        <div>
                          <p className="font-medium">{v.name}</p>
                          <p className="text-[12px] text-ink-3">{v.holders ? `${v.holders.toLocaleString()} holders` : ""}</p>
                        </div>
                      </div>
                    </td>
                    <td className="num py-2.5 pl-3 text-right">{v.count}</td>
                    <td className="num py-2.5 pl-3 text-right">
                      {sol(v.floorSol)}
                      <p className="text-[12px] text-ink-3">{usd(v.floorUsd)}</p>
                    </td>
                    <td className={cx("num py-2.5 pl-3 text-right", (v.change24h ?? 0) < 0 ? "text-danger" : "text-accent")}>{v.change24h != null ? pct(v.change24h) : "—"}</td>
                    <td className="num py-2.5 pl-3 text-right text-ink-2">{usd(v.volume24h, { compact: true })}</td>
                    <td className="num py-2.5 pr-4 pl-3 text-right font-semibold">
                      {sol(v.floorSol * v.count)}
                      <p className="text-[12px] font-normal text-ink-3">{usd(v.floorUsd * v.count)}</p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="border-t border-line px-4 py-2.5 text-[12px] text-ink-3">
            Floor is the cheapest listing across marketplaces, so it&apos;s roughly what you&apos;d get selling one right now. Rare items can be worth more.
          </p>
        </Panel>
      )}

      {positions.length > 0 && (
        <Panel pad={false} title={`Liquidity positions (${positions.length})`}>
          <ul className="divide-y divide-line">
            {positions.map((n) => (
              <li key={n.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <Layers className="size-5 shrink-0 text-ink-2" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{n.name}</p>
                  <p className="text-[12px] text-ink-3">Manage it in the protocol that created it. Don&apos;t burn it: it holds your liquidity.</p>
                </div>
                <ExternalLink href={`https://solscan.io/token/${n.id}`} className="ml-auto text-[12px]">
                  Solscan
                </ExternalLink>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {scams.length + suspicious.length > 0 && <ScamList items={[...scams, ...suspicious]} verdicts={d.verdicts} />}

      {other.length > 0 && (
        <Panel pad={false} title={`Other NFTs (${other.length})`}>
          <ul className="divide-y divide-line">
            {other.slice(0, 30).map((n) => (
              <li key={n.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{n.name}</p>
                  <p className="truncate text-[12px] text-ink-3">{n.collection?.name || "No collection"}</p>
                </div>
                {n.compressed && <Badge>Compressed</Badge>}
              </li>
            ))}
          </ul>
          <p className="border-t border-line px-4 py-2.5 text-[12px] text-ink-3">Not in a collection Coingecko tracks, so there&apos;s no floor price to value them at.</p>
        </Panel>
      )}

      <ShowData
        sources={[`RPC getAssetsByOwner (${wallet.slice(0, 4)}…)`, "/nfts/list?asset_platform_id=solana", ...d.valued.map((v) => `/nfts/${v.id}`)]}
      />
    </div>
  );
}

function ScamList({ items, verdicts }: { items: Nft[]; verdicts: Map<string, Verdict> }) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, 12);
  return (
    <Panel pad={false} title={`Scam and suspicious airdrops (${items.length})`}>
      <ul className="divide-y divide-line">
        {shown.map((n) => {
          const v = verdicts.get(n.id)!;
          return (
            <li key={n.id} className="flex items-start gap-3 px-4 py-2.5 text-sm">
              <AlertOctagon className={cx("mt-0.5 size-4 shrink-0", v.kind === "scam" ? "text-danger" : "text-warn")} aria-hidden />
              <div className="min-w-0 flex-1">
                {/* Shown as plain text, never as a link: these names are bait. */}
                <p className="truncate font-medium">{n.name.replace(/[​-‏⁠﻿]/g, "")}</p>
                <p className="text-[12px] text-ink-3">{v.reasons.join(" · ")}</p>
              </div>
              <Badge tone={v.kind === "scam" ? "bad" : "warn"}>{v.kind}</Badge>
            </li>
          );
        })}
      </ul>
      {items.length > 12 && (
        <button onClick={() => setAll(!all)} className="w-full border-t border-line py-2.5 text-[13px] text-ink-2 hover:bg-sunken">
          {all ? "Show fewer" : `Show all ${items.length}`}
        </button>
      )}
    </Panel>
  );
}
