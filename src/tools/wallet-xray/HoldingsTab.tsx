"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { TokenAvatar } from "@/components/TokenPicker";
import { Answer, Badge, CopyButton, EmptyState, Notice, Panel, Segmented, Stat, Toggle, cx } from "@/components/ui";
import { pct, short, usd } from "@/lib/cg";
import { useFetch } from "@/lib/hooks";
import { getQuote } from "@/lib/jupiter";
import { mapLimit } from "@/lib/async";
import type { XrayData } from "./Tool";

type Liq = "deep" | "thin" | "hard" | "none" | "checking";
const LIQ_LABEL: Record<Liq, string> = { deep: "Sellable", thin: "Thin market", hard: "Hard to sell", none: "No market", checking: "Checking…" };
const LIQ_TONE: Record<Liq, "good" | "warn" | "bad" | "neutral"> = { deep: "good", thin: "warn", hard: "bad", none: "bad", checking: "neutral" };
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const MAX_QUOTES = 40;

type Exit = { ok: true; usd: number; loss: number } | { ok: false };

/** Live quotes to sell each holding (≥ $1) into USDC: what the wallet is really worth in cash. */
async function quoteExits(d: XrayData): Promise<Map<string, Exit>> {
  const items = d.holdings
    .filter((h) => !h.native && h.mint !== USDC && h.balance > 0 && (h.valueUsd ?? 0) >= 1 && d.meta.get(h.mint)?.decimals != null)
    .slice(0, MAX_QUOTES);
  const res = await mapLimit(items, 4, (h) => {
    const dec = d.meta.get(h.mint)!.decimals;
    return getQuote(h.mint, BigInt(Math.floor(h.balance * 10 ** dec)), { outputMint: USDC, slippageBps: 100 });
  });
  const out = new Map<string, Exit>();
  res.forEach((r, i) => {
    const h = items[i];
    if (r.status === "rejected") return out.set(h.mint, { ok: false });
    const usdOut = Number(r.value.outAmount) / 1e6;
    out.set(h.mint, { ok: true, usd: usdOut, loss: h.valueUsd ? 1 - usdOut / h.valueUsd : 0 });
  });
  return out;
}

const liqOf = (e: Exit | undefined, native: boolean, mint: string, value: number | null): Liq => {
  if (native || mint === USDC) return "deep";
  if ((value ?? 0) < 1) return "none";
  if (!e) return "checking";
  if (!e.ok) return "none";
  return e.loss < 0.03 ? "deep" : e.loss < 0.25 ? "thin" : "hard";
};

export function HoldingsTab({ d }: { d: XrayData }) {
  const [hideSmall, setHideSmall] = useState(true);
  const [sort, setSort] = useState<"value" | "change">("value");
  const exits = useFetch(`exits:${d.address}`, () => quoteExits(d));

  const rows = useMemo(() => {
    return d.holdings
      .filter((h) => h.balance > 0)
      .map((h) => {
        const e = exits.data?.get(h.mint);
        const exitUsd = h.native || h.mint === USDC ? h.valueUsd : e?.ok ? e.usd : e ? 0 : null;
        return { ...h, image: d.meta.get(h.mint)?.image, exit: e, exitUsd, liq: exits.data || h.native || h.mint === USDC ? liqOf(e, h.native, h.mint, h.valueUsd) : ("checking" as Liq) };
      })
      .sort((a, b) => (sort === "value" ? (b.valueUsd ?? -1) - (a.valueUsd ?? -1) : (a.change24h ?? 0) - (b.change24h ?? 0)));
  }, [d, sort, exits.data]);

  const shown = hideSmall ? rows.filter((r) => (r.valueUsd ?? 0) >= 1) : rows;
  const measured = rows.filter((r) => r.exitUsd != null);
  const cashOut = measured.reduce((s, r) => s + (r.exitUsd ?? 0), 0);
  const measuredValue = measured.reduce((s, r) => s + (r.valueUsd ?? 0), 0);
  const stuck = rows.filter((r) => r.liq === "none" && (r.valueUsd ?? 0) >= 1);
  const stuckUsd = stuck.reduce((s, r) => s + (r.valueUsd ?? 0), 0);
  const top = rows[0];
  const topShare = top && d.totalUsd > 0 ? ((top.valueUsd ?? 0) / d.totalUsd) * 100 : 0;
  const changeUsd = rows.reduce((s, r) => s + (r.valueUsd != null && r.change24h != null ? r.valueUsd - r.valueUsd / (1 + r.change24h / 100) : 0), 0);

  if (!rows.length) return <EmptyState title="This wallet holds nothing on Solana" />;

  return (
    <div className="flex flex-col gap-5">
      <Answer>
        Worth {usd(d.totalUsd)} across {rows.length} token{rows.length > 1 ? "s" : ""}
        {exits.data && measuredValue > 0 ? `. Selling it all right now would get about ${usd(cashOut)}.` : "."}
      </Answer>
      <div className="grid grid-cols-2 gap-4 rounded-lg border border-line bg-surface p-4 sm:grid-cols-4">
        <Stat label="Total value" value={usd(d.totalUsd)} />
        <Stat label="24h change" value={`${changeUsd >= 0 ? "+" : "−"}${usd(Math.abs(changeUsd))}`} tone={changeUsd >= 0 ? "good" : "bad"} />
        <Stat
          label="Cash-out value"
          value={exits.data ? usd(cashOut) : exits.loading ? "Checking…" : "—"}
          sub={exits.data ? `live quotes for ${measured.length} holdings worth ${usd(measuredValue, { compact: true })}` : "getting live sell quotes"}
          tone={exits.data && measuredValue > 0 && cashOut < measuredValue * 0.9 ? "warn" : undefined}
        />
        <Stat label="Biggest position" value={top ? top.symbol : "—"} sub={top ? `${topShare.toFixed(0)}% of the wallet` : undefined} />
      </div>
      {d.truncated && <Notice tone="neutral">Showing the 1,000 most valuable tokens. The rest are worth less.</Notice>}
      {stuck.length > 0 && (
        <Notice tone="warn">
          {stuck.length} token{stuck.length > 1 ? "s show" : " shows"} a price ({usd(stuckUsd)} in total) but no route can sell {stuck.length > 1 ? "them" : "it"} right now.{" "}
          <Link href={`/tools/wallet-cleanup?wallet=${d.address}`} className="underline underline-offset-2">
            Clean them up
          </Link>
        </Notice>
      )}

      <Panel
        pad={false}
        title="Holdings"
        action={
          <div className="flex items-center gap-3">
            <Toggle checked={hideSmall} onChange={setHideSmall} label="Hide under $1" />
            <Segmented
              size="sm"
              value={sort}
              onChange={setSort}
              options={[
                { id: "value", label: "Value" },
                { id: "change", label: "Biggest drop" },
              ]}
            />
          </div>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-line text-left text-[12px] text-ink-3">
                <th className="py-2 pl-4 font-medium">Token</th>
                <th className="py-2 pl-4 text-right font-medium">Balance</th>
                <th className="py-2 pl-4 text-right font-medium">Price</th>
                <th className="py-2 pl-4 text-right font-medium">24h</th>
                <th className="py-2 pl-4 text-right font-medium">Value</th>
                <th className="py-2 pr-4 pl-4 font-medium">Market</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {shown.map((r) => (
                <tr key={r.mint}>
                  <td className="py-2.5 pl-4">
                    <div className="flex items-center gap-2.5">
                      <TokenAvatar src={r.image} symbol={r.symbol} size={24} />
                      <div className="min-w-0">
                        <p className="font-medium">{r.symbol}</p>
                        <p className="num flex items-center text-[11px] text-ink-3">
                          {r.native ? "Native SOL" : short(r.mint)}
                          {!r.native && <CopyButton text={r.mint} label="mint" className="ml-1" />}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="num py-2.5 pl-4 text-right">{r.balance.toLocaleString(undefined, { maximumFractionDigits: 4 })}</td>
                  <td className="num py-2.5 pl-4 text-right">{r.priceUsd == null ? "—" : usd(r.priceUsd)}</td>
                  <td className={cx("num py-2.5 pl-4 text-right", (r.change24h ?? 0) <= -0.05 ? "text-danger" : (r.change24h ?? 0) >= 0.05 ? "text-accent" : "text-ink-3")}>{r.change24h == null ? "—" : Math.abs(r.change24h) < 0.05 ? "0.0%" : pct(r.change24h)}</td>
                  <td className="num py-2.5 pl-4 text-right font-medium">{r.valueUsd == null ? "—" : usd(r.valueUsd)}</td>
                  <td className="py-2.5 pr-4 pl-4">
                    <span className="flex items-center gap-2">
                      <Badge tone={LIQ_TONE[r.liq]}>{LIQ_LABEL[r.liq]}</Badge>
                      {r.exit?.ok && r.liq !== "deep" && <span className="num text-[12px] text-ink-3">sells for {usd(r.exit.usd)}</span>}
                      {!r.native && (
                        <Link href={`/tools/token-check?token=${r.mint}`} className="text-[12px] text-ink-3 underline underline-offset-2 hover:text-ink">
                          Check
                        </Link>
                      )}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {hideSmall && shown.length < rows.length && (
            <button onClick={() => setHideSmall(false)} className="w-full border-t border-line py-2.5 text-[13px] text-ink-2 hover:bg-sunken">
              Show {rows.length - shown.length} more under $1
            </button>
          )}
        </div>
      </Panel>
    </div>
  );
}
