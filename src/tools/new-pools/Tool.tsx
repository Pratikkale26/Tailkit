"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { PublicKey } from "@solana/web3.js";
import { useConnection } from "@solana/wallet-adapter-react";
import { RotateCw } from "lucide-react";
import { TokenAvatar } from "@/components/TokenPicker";
import { Badge, Button, EmptyState, ErrorState, LoadingRows, Panel, Select, ShareButton, ShowData, Toggle, cx } from "@/components/ui";
import { useFetch, useQueryState } from "@/lib/hooks";
import { ago, cg, num, pct, short, usd } from "@/lib/cg";
import { isSuspiciousPool } from "@/lib/onchain";

type Row = {
  pool: string;
  name: string;
  dex: string;
  createdAt: string;
  reserveUsd: number;
  volume24h: number;
  fdvUsd: number;
  change1h: number;
  buys1h: number;
  sells1h: number;
  token: { address: string; symbol: string; name: string; image?: string };
};

type Auth = { mint: boolean; freeze: boolean };

const AGE = { "1": "1 hour", "6": "6 hours", "24": "24 hours", "72": "3 days" } as const;
const LIQ = { "1000": "$1k", "10000": "$10k", "50000": "$50k", "100000": "$100k" } as const;
const VOL = { "0": "Any", "10000": "$10k", "100000": "$100k" } as const;
const TOP10 = { "": "Any", "50": "50%", "30": "30%" } as const;
const k$ = (n: number) => (n >= 10_000 ? usd(n, { compact: true }) : `$${Math.round(n).toLocaleString("en-US")}`);
const SORT = { pool_created_at_desc: "Newest", h1_trending: "Trending (1h)", h24_volume_usd_desc: "Volume (24h)" } as const;

async function loadPage(params: Record<string, string | number>) {
  const r = await cg<{
    data: { attributes: Record<string, unknown>; relationships: Record<string, { data: { id: string } | null }> }[];
    included?: { id: string; type: string; attributes: Record<string, unknown> }[];
  }>("onchain/pools/megafilter", params);
  const inc = new Map((r.included ?? []).map((i) => [i.id, i.attributes]));
  return r.data.map((p): Row => {
    const a = p.attributes;
    const baseId = p.relationships.base_token?.data?.id ?? "";
    const t = inc.get(baseId) ?? {};
    const tx = (a.transactions as Record<string, { buys: number; sells: number }>)?.h1 ?? { buys: 0, sells: 0 };
    const img = t.image_url as string | undefined;
    return {
      pool: String(a.address),
      name: String(a.name),
      dex: String(inc.get(p.relationships.dex?.data?.id ?? "")?.name ?? p.relationships.dex?.data?.id ?? ""),
      createdAt: String(a.pool_created_at),
      reserveUsd: num(a.reserve_in_usd),
      volume24h: num((a.volume_usd as Record<string, unknown>)?.h24),
      fdvUsd: num(a.fdv_usd),
      change1h: num((a.price_change_percentage as Record<string, unknown>)?.h1),
      buys1h: num(tx.buys),
      sells1h: num(tx.sells),
      token: { address: baseId.replace(/^solana_/, ""), symbol: String(t.symbol ?? "?"), name: String(t.name ?? ""), image: img && img !== "missing.png" ? img : undefined },
    };
  });
}

export default function NewPools() {
  const { connection } = useConnection();
  const [age, setAge] = useQueryState("age", "24");
  const [liq, setLiq] = useQueryState("liq", "10000");
  const [vol, setVol] = useQueryState("vol", "0");
  const [top10, setTop10] = useQueryState("top10", "");
  const [sort, setSort] = useQueryState("sort", "pool_created_at_desc");
  const [trust, setTrust] = useQueryState("trust", "0");
  const [social, setSocial] = useQueryState("social", "0");
  const [revoked, setRevoked] = useQueryState("revoked", "1");
  const [pages, setPages] = useState(1);
  const [tick, setTick] = useState(0);
  const [live, setLive] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!live) return;
    const id = setInterval(() => setTick((t) => t + 1), 60_000);
    return () => clearInterval(id);
  }, [live]);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 5_000);
    return () => clearInterval(id);
  }, []);

  const params = useMemo(() => {
    const checks = [trust === "1" && "good_gt_score", social === "1" && "has_social"].filter(Boolean).join(",");
    return {
      networks: "solana",
      sort,
      pool_created_hour_max: age,
      reserve_in_usd_min: liq,
      ...(vol !== "0" ? { h24_volume_usd_min: vol } : {}),
      ...(top10 ? { top_10_holders_percentage_max: top10 } : {}),
      ...(checks ? { checks } : {}),
      include: "base_token,quote_token,dex",
    };
  }, [age, liq, vol, top10, sort, trust, social]);

  const key = `radar:${JSON.stringify(params)}:${pages}:${tick}`;
  const { data, error, loading, retry } = useFetch(key, async () => {
    const all = await Promise.all(Array.from({ length: pages }, (_, i) => loadPage({ ...params, page: i + 1 })));
    const rows = all.flat().filter((r, i, arr) => arr.findIndex((x) => x.pool === r.pool) === i);
    // Mint & freeze authority straight from the chain, 100 mints per call.
    const auth = new Map<string, Auth>();
    const mints = [...new Set(rows.map((r) => r.token.address).filter(Boolean))];
    for (let i = 0; i < mints.length; i += 100) {
      const chunk = mints.slice(i, i + 100);
      const infos = await connection.getMultipleParsedAccounts(chunk.map((m) => new PublicKey(m))).catch(() => null);
      infos?.value.forEach((acc, j) => {
        const info = acc && "parsed" in acc.data ? (acc.data.parsed?.info as { mintAuthority?: string | null; freezeAuthority?: string | null }) : null;
        if (info) auth.set(chunk[j], { mint: !info.mintAuthority, freeze: !info.freezeAuthority });
      });
    }
    return { rows, auth, at: Date.now(), fullPage: all.at(-1)?.length === 20 };
  });

  const shown = useMemo(() => {
    if (!data) return [];
    return data.rows.filter((r) => {
      if (revoked !== "1") return true;
      const a = data.auth.get(r.token.address);
      return a?.mint && a?.freeze;
    });
  }, [data, revoked]);
  const hidden = data ? data.rows.length - shown.length : 0;

  const filters = (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      <Pick label="Created in the last" value={age} onChange={setAge} options={AGE} />
      <Pick label="Min liquidity" value={liq} onChange={setLiq} options={LIQ} />
      <Pick label="Min 24h volume" value={vol} onChange={setVol} options={VOL} />
      <Pick label="Top 10 holders own at most" value={top10} onChange={setTop10} options={TOP10} />
      <Pick label="Sort" value={sort} onChange={setSort} options={SORT} />
    </div>
  );

  return (
    <div className="flex flex-col gap-5">
      <Panel>
        <div className="flex flex-col gap-4">
          {filters}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-line pt-4">
            <Toggle checked={revoked === "1"} onChange={(v) => setRevoked(v ? "1" : "0")} label="Mint & freeze revoked" hint="Checked on-chain" />
            <Toggle checked={trust === "1"} onChange={(v) => setTrust(v ? "1" : "0")} label="Good trust score" />
            <Toggle checked={social === "1"} onChange={(v) => setSocial(v ? "1" : "0")} label="Has socials" />
            <div className="flex w-full items-center justify-between gap-2 sm:ml-auto sm:w-auto">
              <Toggle checked={live} onChange={setLive} label="Auto-refresh" hint="Every minute" />
              <ShareButton />
            </div>
          </div>
        </div>
      </Panel>

      {error && <ErrorState title="Couldn't load pools" message={error} onRetry={retry} />}
      {loading && !data && <LoadingRows rows={8} />}

      {data && (
        <>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <p>
              <span className="font-medium">{shown.length} pools</span>
              {hidden > 0 && <span className="text-ink-3"> · {hidden} hidden because the creator can still mint or freeze</span>}
            </p>
            <span className="ml-auto text-[12px] text-ink-3">Updated {Math.max(0, Math.round((now - data.at) / 1000))}s ago</span>
            <Button size="sm" variant="ghost" onClick={() => setTick((t) => t + 1)} loading={loading}>
              <RotateCw className="size-3.5" aria-hidden /> Refresh
            </Button>
          </div>

          {shown.length === 0 ? (
            <EmptyState title="Nothing matches right now" message="Loosen a filter, or turn off “Mint & freeze revoked” to see everything." />
          ) : (
            <Panel pad={false}>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[880px] text-sm">
                  <thead>
                    <tr className="border-b border-line text-left text-[12px] text-ink-3">
                      <th className="py-2 pl-4 font-medium">Token</th>
                      <th className="py-2 pl-3 font-medium">Age</th>
                      <th className="py-2 pl-3 text-right font-medium">Liquidity</th>
                      <th className="py-2 pl-3 text-right font-medium">Vol 24h</th>
                      <th className="py-2 pl-3 text-right font-medium">FDV</th>
                      <th className="py-2 pl-3 text-right font-medium">1h</th>
                      <th className="py-2 pl-3 text-right font-medium">Buys / sells 1h</th>
                      <th className="py-2 pl-3 font-medium">Authority</th>
                      <th className="py-2 pr-4 pl-3" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {shown.map((r) => {
                      const a = data.auth.get(r.token.address);
                      const sus = isSuspiciousPool({ reserveUsd: r.reserveUsd, volume24h: r.volume24h, createdAt: r.createdAt });
                      const oneSided = r.buys1h > 20 && r.sells1h === 0;
                      return (
                        <tr key={r.pool} className="align-top">
                          <td className="py-2.5 pl-4">
                            <div className="flex items-center gap-2.5">
                              <TokenAvatar src={r.token.image} symbol={r.token.symbol} size={26} />
                              <div className="min-w-0">
                                <p className="flex items-center gap-1.5 font-medium">
                                  <span className="max-w-36 truncate">{r.token.symbol}</span>
                                  {sus && <Badge tone="warn">Overstated liquidity</Badge>}
                                  {oneSided && <Badge tone="bad">No sells</Badge>}
                                </p>
                                <p className="truncate text-[12px] text-ink-3">
                                  {r.name} · {r.dex}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="num py-2.5 pl-3 whitespace-nowrap text-ink-2">{ago(r.createdAt)}</td>
                          <td className="num py-2.5 pl-3 text-right">{k$(r.reserveUsd)}</td>
                          <td className="num py-2.5 pl-3 text-right">{k$(r.volume24h)}</td>
                          <td className="num py-2.5 pl-3 text-right text-ink-2">{r.fdvUsd ? k$(r.fdvUsd) : "—"}</td>
                          <td className={cx("num py-2.5 pl-3 text-right", r.change1h < 0 ? "text-danger" : "text-accent")}>{pct(r.change1h)}</td>
                          <td className="num py-2.5 pl-3 text-right text-ink-2">
                            {r.buys1h} / {r.sells1h}
                          </td>
                          <td className="py-2.5 pl-3">
                            {a ? (
                              <span className="flex gap-1 whitespace-nowrap">
                                <Badge tone={a.mint ? "good" : "bad"}>{a.mint ? "No mint" : "Can mint"}</Badge>
                                <Badge tone={a.freeze ? "good" : "bad"}>{a.freeze ? "No freeze" : "Can freeze"}</Badge>
                              </span>
                            ) : (
                              <span className="text-[12px] text-ink-3">unknown</span>
                            )}
                          </td>
                          <td className="py-2.5 pr-4 pl-3 whitespace-nowrap">
                            <Link href={`/tools/token-check?token=${r.token.address}`} className="text-[13px] font-medium text-ink underline underline-offset-2">
                              Check
                            </Link>
                            <Link href={`/tools/can-i-sell?token=${r.token.address}&amount=100`} className="ml-3 text-[13px] text-ink-2 underline underline-offset-2 hover:text-ink">
                              Exit
                            </Link>
                            <p className="num mt-0.5 text-[11px] text-ink-3">{short(r.token.address)}</p>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {data.fullPage && pages < 5 && (
                <button onClick={() => setPages((p) => p + 1)} className="w-full border-t border-line py-2.5 text-[13px] text-ink-2 hover:bg-sunken" disabled={loading}>
                  {loading ? "Loading…" : "Load 20 more"}
                </button>
              )}
            </Panel>
          )}
          <p className="text-[12px] text-ink-3">New pools are where most rugs happen. Passing these filters doesn&apos;t make a token safe; run the safety check before buying anything.</p>
          <ShowData sources={[`/onchain/pools/megafilter?${new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]))}`, "RPC getMultipleAccounts (mint & freeze authority)"]} />
        </>
      )}
    </div>
  );
}

function Pick<T extends Record<string, string>>({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: T }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[13px] font-medium text-ink-2">{label}</span>
      <Select value={value} onChange={(e) => onChange(e.target.value)}>
        {Object.entries(options).map(([k, l]) => (
          <option key={k} value={k}>
            {l}
          </option>
        ))}
      </Select>
    </label>
  );
}
