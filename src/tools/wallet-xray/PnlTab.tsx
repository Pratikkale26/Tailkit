"use client";

import { useMemo, useState } from "react";
import { TokenAvatar } from "@/components/TokenPicker";
import { Answer, EmptyState, ErrorState, Panel, Segmented, Stat, cx } from "@/components/ui";
import { usd } from "@/lib/cg";
import type { XrayData } from "./Tool";

const signed = (n: number) => `${n >= 0 ? "+" : "−"}${usd(Math.abs(n))}`;

export function PnlTab({ d }: { d: XrayData }) {
  const [view, setView] = useState<"all" | "winners" | "losers">("all");
  const p = d.pnl;

  const rows = useMemo(() => {
    if (!p) return [];
    return p.tokens
      .filter((t) => t.boughtUsd > 0 || t.soldUsd > 0)
      .map((t) => ({ ...t, total: t.realizedUsd + (t.unrealizedUsd ?? 0), image: d.meta.get(t.mint)?.image }))
      .sort((a, b) => Math.abs(b.total) - Math.abs(a.total));
  }, [p, d.meta]);

  if (!p) return <ErrorState title="Profit and loss isn't available for this wallet" message={d.pnlError} />;
  if (!rows.length) return <EmptyState title="No trades found" message="Coingecko has no recorded swaps for this wallet on Solana." />;

  const total = p.realizedUsd + p.unrealizedUsd;
  const winners = rows.filter((r) => r.total > 0);
  const losers = rows.filter((r) => r.total < 0);
  const shown = view === "winners" ? winners.sort((a, b) => b.total - a.total) : view === "losers" ? losers.sort((a, b) => a.total - b.total) : rows;
  const winRate = winners.length + losers.length ? (winners.length / (winners.length + losers.length)) * 100 : 0;
  const best = [...rows].sort((a, b) => b.total - a.total)[0];
  const worst = [...rows].sort((a, b) => a.total - b.total)[0];

  return (
    <div className="flex flex-col gap-5">
      <Answer tone={total >= 0 ? "good" : "bad"}>
        {total >= 0 ? "Up" : "Down"} {usd(Math.abs(total))} overall: {signed(p.realizedUsd)} already taken, {signed(p.unrealizedUsd)} still on paper.
      </Answer>
      <div className="grid grid-cols-2 gap-4 rounded-lg border border-line bg-surface p-4 sm:grid-cols-4">
        <Stat label="Realised" value={signed(p.realizedUsd)} tone={p.realizedUsd >= 0 ? "good" : "bad"} sub="from sells" />
        <Stat label="Unrealised" value={signed(p.unrealizedUsd)} tone={p.unrealizedUsd >= 0 ? "good" : "bad"} sub="still held" />
        <Stat label="Win rate" value={`${winRate.toFixed(0)}%`} sub={`${winners.length} up · ${losers.length} down`} />
        <Stat label="Tokens traded" value={p.totalTokens.toLocaleString()} />
      </div>
      {best && worst && best !== worst && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Highlight label="Best trade" r={best} />
          <Highlight label="Worst trade" r={worst} />
        </div>
      )}
      <Panel
        pad={false}
        title="By token"
        action={
          <Segmented
            size="sm"
            value={view}
            onChange={setView}
            options={[
              { id: "all", label: "All" },
              { id: "winners", label: `Winners ${winners.length}` },
              { id: "losers", label: `Losers ${losers.length}` },
            ]}
          />
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-line text-left text-[12px] text-ink-3">
                <th className="py-2 pl-4 font-medium">Token</th>
                <th className="py-2 pl-4 text-right font-medium">Spent</th>
                <th className="py-2 pl-4 text-right font-medium">Received</th>
                <th className="py-2 pl-4 text-right font-medium">Avg buy</th>
                <th className="py-2 pl-4 text-right font-medium">Realised</th>
                <th className="py-2 pl-4 text-right font-medium">Unrealised</th>
                <th className="py-2 pr-4 pl-4 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {shown.slice(0, 200).map((r) => (
                <tr key={r.mint}>
                  <td className="py-2.5 pl-4">
                    <div className="flex items-center gap-2.5">
                      <TokenAvatar src={r.image} symbol={r.symbol} size={22} />
                      <div>
                        <p className="font-medium">{r.symbol}</p>
                        <p className="num text-[11px] text-ink-3">
                          {r.buyCount} buy{r.buyCount === 1 ? "" : "s"} · {r.sellCount} sell{r.sellCount === 1 ? "" : "s"}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="num py-2.5 pl-4 text-right">{usd(r.boughtUsd)}</td>
                  <td className="num py-2.5 pl-4 text-right">{usd(r.soldUsd)}</td>
                  <td className="num py-2.5 pl-4 text-right text-ink-2">{r.avgBuyUsd ? usd(r.avgBuyUsd) : "—"}</td>
                  <td className={cx("num py-2.5 pl-4 text-right", r.realizedUsd < 0 ? "text-danger" : r.realizedUsd > 0 && "text-accent")}>{signed(r.realizedUsd)}</td>
                  <td className={cx("num py-2.5 pl-4 text-right", (r.unrealizedUsd ?? 0) < 0 ? "text-danger" : (r.unrealizedUsd ?? 0) > 0 && "text-accent")}>
                    {r.unrealizedUsd == null ? <span className="text-ink-3">closed</span> : signed(r.unrealizedUsd)}
                  </td>
                  <td className={cx("num py-2.5 pr-4 pl-4 text-right font-medium", r.total < 0 ? "text-danger" : "text-accent")}>{signed(r.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {shown.length > 200 && <p className="border-t border-line px-4 py-2.5 text-[13px] text-ink-3">Showing the 200 largest of {shown.length}.</p>}
        </div>
      </Panel>
      <p className="text-[12px] text-ink-3">Profit and loss is calculated by Coingecko from this wallet&apos;s on-chain swaps using average cost. Tokens received as transfers or airdrops count as bought at $0.</p>
    </div>
  );
}

function Highlight({ label, r }: { label: string; r: { symbol: string; image?: string; total: number; boughtUsd: number } }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-line bg-surface p-4">
      <TokenAvatar src={r.image} symbol={r.symbol} size={32} />
      <div className="min-w-0">
        <p className="text-[12px] text-ink-3">{label}</p>
        <p className="font-medium">
          {r.symbol}{" "}
          <span className={cx("num", r.total < 0 ? "text-danger" : "text-accent")}>{signed(r.total)}</span>
        </p>
        {r.boughtUsd > 0 && <p className="num text-[12px] text-ink-3">on {usd(r.boughtUsd)} spent ({((r.total / r.boughtUsd) * 100).toFixed(0)}%)</p>}
      </div>
    </div>
  );
}
