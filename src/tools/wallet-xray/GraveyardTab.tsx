"use client";

import { useMemo } from "react";
import Link from "next/link";
import { Skull } from "lucide-react";
import { TokenAvatar } from "@/components/TokenPicker";
import { Answer, EmptyState, ErrorState, Panel, Stat } from "@/components/ui";
import { usd } from "@/lib/cg";
import type { XrayData } from "./Tool";

/** Tokens where at least 90% of the money put in is gone (realised + unrealised). */
export function GraveyardTab({ d }: { d: XrayData }) {
  const held = useMemo(() => new Map(d.holdings.map((h) => [h.mint, h])), [d.holdings]);
  const graves = useMemo(() => {
    if (!d.pnl) return [];
    return d.pnl.tokens
      .filter((t) => t.boughtUsd >= 1)
      .map((t) => {
        const h = held.get(t.mint);
        // Coingecko's P&L accounts for tokens moved out by transfer, so trust it over a naive spent-minus-received.
        const lost = -(t.realizedUsd + (t.unrealizedUsd ?? 0));
        const now = Math.max(0, t.boughtUsd - t.soldUsd - lost);
        return { ...t, now, lost, lostPct: (lost / t.boughtUsd) * 100, stillHeld: !!h && h.balance > 0, image: d.meta.get(t.mint)?.image };
      })
      .filter((t) => t.lostPct >= 90)
      .sort((a, b) => b.lost - a.lost);
  }, [d, held]);

  if (!d.pnl) return <ErrorState title="Trade history isn't available for this wallet" message={d.pnlError} />;
  if (!graves.length) return <EmptyState title="No graveyard" message="Nothing this wallet bought has lost 90% or more. Rare." />;

  const buried = graves.reduce((s, g) => s + g.lost, 0);
  const stillHeld = graves.filter((g) => g.stillHeld);

  return (
    <div className="flex flex-col gap-5">
      <Answer tone="bad">
        {graves.length} token{graves.length > 1 ? "s" : ""} lost 90% or more, burying {usd(buried)}.
      </Answer>
      <div className="grid grid-cols-3 gap-4 rounded-lg border border-line bg-surface p-4">
        <Stat label="Buried" value={usd(buried)} tone="bad" />
        <Stat label="Tombstones" value={graves.length} />
        <Stat label="Still in the wallet" value={stillHeld.length} sub={stillHeld.length ? "could be claimed as a loss" : undefined} />
      </div>
      <Panel pad={false}>
        <ul className="-mb-px grid overflow-hidden rounded-lg sm:grid-cols-2 lg:grid-cols-3">
          {graves.slice(0, 60).map((g) => (
            <li key={g.mint} className="flex items-start gap-3 border-b border-line p-4 sm:border-r">
              <div className="relative">
                <TokenAvatar src={g.image} symbol={g.symbol} size={32} />
                <Skull className="absolute -right-1 -bottom-1 size-3.5 rounded-full bg-surface p-px text-ink-3" aria-hidden />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{g.symbol}</p>
                <p className="num text-[12px] text-ink-3">
                  {usd(g.boughtUsd)} in → {usd(g.soldUsd + g.now)} out
                </p>
                <p className="num text-sm text-danger">
                  −{usd(g.lost)} ({Math.min(100, g.lostPct).toFixed(0)}%)
                </p>
                {g.stillHeld && (
                  <Link href={`/tools/wallet-xray?wallet=${d.address}&tab=loss`} className="text-[12px] text-ink-2 underline underline-offset-2 hover:text-ink">
                    Still held — add to loss report
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      </Panel>
      {graves.length > 60 && <p className="text-[13px] text-ink-3">Showing the 60 most expensive of {graves.length}.</p>}
    </div>
  );
}
