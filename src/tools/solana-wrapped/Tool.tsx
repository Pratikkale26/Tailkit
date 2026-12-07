"use client";

import Link from "next/link";
import { useState } from "react";
import { Download } from "lucide-react";
import { SAMPLE_WALLETS, WalletInput } from "@/components/WalletInput";
import { Badge, CopyButton, ErrorState, LoadingRows, Panel, ShowData, Stat, Toggle, cx } from "@/components/ui";
import { useFetch, useQueryState } from "@/lib/hooks";
import { cg, isSolAddress, short, usd } from "@/lib/cg";
import { parseTransfers, type Transfer } from "@/lib/poison";
import { getPnl } from "@/lib/xray";
import { wrap, yearWindows, type Wrapped } from "@/lib/wrapped";

const MAX_PAGES = 5; // per 30-day window, 100 transfers a page
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

type Page = Parameters<typeof parseTransfers>[0];

async function windowTransfers(wallet: string, from: number, to: number) {
  const out: Transfer[] = [];
  let cursor: string | undefined;
  let pages = 0;
  do {
    const r = await cg<Page>(`onchain/networks/solana/wallets/${wallet}/transfers`, { from, to, cursor });
    out.push(...parseTransfers(r));
    cursor = r.meta?.next_cursor ?? undefined;
    pages++;
  } while (cursor && pages < MAX_PAGES);
  return { out, capped: !!cursor };
}

async function load(wallet: string) {
  const now = Date.now();
  const year = new Date(now).getUTCFullYear();
  const windows = yearWindows(year, now);
  const transfers: Transfer[] = [];
  let capped = false;
  // A few windows at a time keeps well inside the proxy's rate limit.
  for (let i = 0; i < windows.length; i += 4) {
    const batch = await Promise.all(windows.slice(i, i + 4).map((w) => windowTransfers(wallet, w.from, w.to)));
    for (const b of batch) {
      transfers.push(...b.out);
      capped ||= b.capped;
    }
  }
  const pnl = await getPnl(wallet).catch(() => null);
  // The viewer's time zone, so "night owl" means their night.
  return { w: wrap(wallet, year, transfers, pnl?.tokens ?? [], new Date().getTimezoneOffset()), capped, hasPnl: !!pnl };
}

export default function SolanaWrapped() {
  const [wallet, setWallet] = useQueryState("wallet", "");
  const valid = isSolAddress(wallet);
  const { data, error, loading, retry } = useFetch(valid ? `wrapped:${wallet}` : null, () => load(wallet));

  return (
    <div className="flex flex-col gap-5">
      <WalletInput key={wallet} value={wallet} onSubmit={setWallet} cta="Wrap my year" sample={SAMPLE_WALLETS.trader} />
      {!wallet && <p className="text-sm text-ink-3">Your year on Solana: how active you were, what you moved most, your best and worst trades, the scams you dodged, and a card to share.</p>}
      {wallet && !valid && <ErrorState title="That isn't a Solana address" />}
      {error && <ErrorState title="Couldn't wrap this wallet's year" message={error} onRetry={retry} />}
      {loading && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-ink-3">Reading a year of transfers. Busy wallets take a few seconds…</p>
          <LoadingRows rows={5} />
        </div>
      )}
      {data && !loading && <Result {...data} wallet={wallet} />}
    </div>
  );
}

function Result({ w, capped, hasPnl, wallet }: { w: Wrapped; capped: boolean; hasPnl: boolean; wallet: string }) {
  const plus = capped ? "+" : "";
  const peak = Math.max(1, ...w.months);
  const thisMonth = new Date().getUTCMonth();

  return (
    <div className="flex flex-col gap-5">
      <div className="card overflow-hidden">
        <div className="grid md:grid-cols-[1.1fr_1fr]">
          <div className="flex flex-col justify-between gap-6 border-b-2 border-edge bg-brand p-6 text-brand-ink md:border-r-2 md:border-b-0">
            <span className="eyebrow">My Solana {w.year}</span>
            <div className="flex flex-col gap-2">
              <h2 className="headline text-4xl uppercase sm:text-5xl">{w.persona.title}</h2>
              <p className="text-lg">{w.persona.line}</p>
              <p className="text-[13px] opacity-80">Why: {w.persona.why}.</p>
              {w.alsoFits.length > 0 && (
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <span className="eyebrow text-[10px]">Also</span>
                  {w.alsoFits.map((p) => (
                    <span key={p.id} title={p.why} className="rounded-md border-[1.5px] border-brand-ink px-1.5 py-0.5 text-[12px] font-semibold">
                      {p.title}
                    </span>
                  ))}
                </div>
              )}
            </div>
            <span className="num text-[13px] font-medium">{short(wallet)}</span>
          </div>
          <div className="grid grid-cols-2 gap-5 p-6">
            <Stat label="Transfers" value={`${w.transfers.toLocaleString()}${plus}`} sub={w.first ? `first on ${new Date(w.first).toLocaleDateString("en-US", { day: "numeric", month: "short" })}` : "none"} />
            <Stat label="Active days" value={w.activeDays} sub={`longest streak ${w.longestStreak} ${w.longestStreak === 1 ? "day" : "days"}`} />
            <Stat label="Tokens touched" value={w.tokensTouched} sub={`sent to ${w.sentTo} ${w.sentTo === 1 ? "address" : "addresses"}`} />
            <Stat label="Busiest month" value={w.busiestMonth != null ? MONTHS[w.busiestMonth] : "—"} sub={w.busiestMonth != null ? `${w.months[w.busiestMonth]}${plus} transfers` : undefined} />
          </div>
        </div>
      </div>

      <ShareCard w={w} wallet={wallet} />

      {w.transfers > 0 && (
        <Panel title={`Your ${w.year}, month by month`}>
          <div className="flex h-40 items-end gap-1.5 sm:gap-3" role="img" aria-label={`Transfers per month: ${w.months.map((n, i) => `${MONTHS[i]} ${n}`).join(", ")}`}>
            {w.months.map((n, i) => (
              <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5" title={`${MONTHS[i]}: ${n} transfers`}>
                {n > 0 && <span className="num text-[11px] text-ink-3">{n}</span>}
                <div
                  className={cx("w-full rounded-t-[4px] border-2 border-b-0 border-edge", i === w.busiestMonth ? "bg-brand" : "bg-cat-markets", i > thisMonth && "opacity-0")}
                  style={{ height: `${Math.max(n ? 4 : 0, (n / peak) * 100)}%` }}
                />
                <span className={cx("eyebrow text-[10px]", i === w.busiestMonth ? "text-ink" : "text-ink-3")}>{MONTHS[i]}</span>
              </div>
            ))}
          </div>
        </Panel>
      )}

      <div className="grid gap-5 md:grid-cols-2">
        <Panel pad={false} title="Most-moved tokens">
          {w.topTokens.length ? (
            <ol className="divide-y divide-line">
              {w.topTokens.map((t, i) => (
                <li key={t.mint} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                  <span className="headline w-5 text-ink-3">{i + 1}</span>
                  <span className="flex-1 font-medium">{t.symbol}</span>
                  <span className="num text-ink-2">{t.count} transfers</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="p-4 text-sm text-ink-3">Nothing moved this year.</p>
          )}
        </Panel>

        <Panel pad={false} title="Scams you dodged">
          <div className="grid grid-cols-2 gap-4 p-4">
            <Stat label="Dust received" value={w.dust} tone={w.dust ? "warn" : "good"} sub="near-zero bait transfers" />
            <Stat label="Look-alike addresses" value={w.lookalikes} tone={w.lookalikes ? "bad" : "good"} sub="address poisoning" />
          </div>
          <p className="border-t border-line px-4 py-2.5 text-[13px] text-ink-2">
            Check the details in{" "}
            <Link href={`/tools/address-poisoning?wallet=${wallet}`} className="font-medium text-ink underline underline-offset-2">
              Address Poisoning
            </Link>{" "}
            and{" "}
            <Link href={`/tools/nft-check?wallet=${wallet}`} className="font-medium text-ink underline underline-offset-2">
              NFT Check
            </Link>
            .
          </p>
        </Panel>
      </div>

      {hasPnl && w.trading.tokens > 0 && (
        <Panel
          pad={false}
          title="Trading"
          action={<Badge>All time</Badge>}
        >
          <div className="grid grid-cols-2 gap-4 p-4 sm:grid-cols-4">
            <Stat label="Realized P&L" value={usd(w.trading.realizedUsd, { compact: true })} tone={w.trading.realizedUsd >= 0 ? "good" : "bad"} sub={`${w.trading.tokens} tokens traded`} />
            <Stat label="Best trade" value={w.trading.best?.symbol ?? "—"} tone={w.trading.best ? "good" : undefined} sub={w.trading.best ? `+${usd(w.trading.best.usd, { compact: true })}` : "no winners yet"} />
            <Stat label="Worst trade" value={w.trading.worst?.symbol ?? "—"} tone={w.trading.worst ? "bad" : undefined} sub={w.trading.worst ? usd(w.trading.worst.usd, { compact: true }) : "no losers"} />
            <Stat label="Win rate" value={w.trading.winRate != null ? `${Math.round(w.trading.winRate * 100)}%` : "—"} sub={`${usd(w.trading.volumeUsd, { compact: true })} volume`} />
          </div>
          <p className="border-t border-line px-4 py-2.5 text-[12px] text-ink-3">
            Coingecko&apos;s wallet P&amp;L covers the wallet&apos;s whole history, not just {w.year}. Stablecoins are left out of best and worst. Full breakdown in{" "}
            <Link href={`/tools/wallet-xray?wallet=${wallet}`} className="underline underline-offset-2">
              Wallet X-Ray
            </Link>
            .
          </p>
        </Panel>
      )}

      {capped && <p className="text-[12px] text-ink-3">This wallet is very busy, so up to 500 transfers a month were read. Counts marked + are at least that many.</p>}
      <ShowData sources={[`/onchain/networks/solana/wallets/${wallet.slice(0, 4)}…/transfers (${w.year}, in 30-day windows)`, `/onchain/wallets/${wallet.slice(0, 4)}…/pnl?networks=solana`]} />
    </div>
  );
}

function ShareCard({ w, wallet }: { w: Wrapped; wallet: string }) {
  const [showWallet, setShowWallet] = useState(false);
  const top = w.topTokens[0]?.symbol ?? "";
  const q = new URLSearchParams({
    y: String(w.year),
    t: w.persona.title,
    l: w.persona.brag,
    tx: String(w.transfers),
    d: String(w.activeDays),
    s: String(w.longestStreak),
    tk: String(w.tokensTouched),
    m: w.busiestMonth != null ? String(w.busiestMonth) : "",
    top,
    mo: w.months.join(","),
    sc: String(w.dust + w.lookalikes),
    ...(showWallet ? { w: short(wallet) } : {}),
  });
  const img = `/api/wrapped-card?${q}`;
  const tweet = `My Solana ${w.year}: ${w.persona.title}. ${w.transfers.toLocaleString()} transfers, ${w.activeDays} active days${top ? `, top token ${top}` : ""}.\n\nGet yours, free:`;
  // The share page carries the card's numbers, so the link unfurls into this card on X.
  const share = typeof window !== "undefined" ? `${window.location.origin}/wrapped?${q}` : "";

  return (
    <Panel
      title="Your card"
      action={<Toggle checked={showWallet} onChange={setShowWallet} label="Show wallet" />}
    >
      <div className="flex flex-col gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element -- generated PNG */}
        <img src={img} alt={`My Solana ${w.year}: ${w.persona.title}`} width={1200} height={630} className="h-auto w-full max-w-2xl rounded-lg border-2 border-edge" />
        <div className="flex flex-wrap gap-3">
          <a
            href={img}
            download={`solana-wrapped-${w.year}.png`}
            className="lift inline-flex h-11 items-center gap-2 rounded-lg border-2 border-edge bg-brand px-4 text-sm font-semibold text-brand-ink shadow-hard-sm"
          >
            <Download className="size-4" aria-hidden /> Download card
          </a>
          <a
            href={`https://x.com/intent/post?text=${encodeURIComponent(tweet)}&url=${encodeURIComponent(share)}`}
            target="_blank"
            rel="noreferrer"
            className="lift inline-flex h-11 items-center gap-2 rounded-lg border-2 border-edge bg-ink px-4 text-sm font-semibold text-paper shadow-hard-sm"
          >
            Post on X
          </a>
          <CopyButton text={share} label="Copy link" className="h-11 rounded-lg border-2 border-edge bg-surface px-4 text-sm font-semibold text-ink shadow-hard-sm hover:bg-sunken" />
        </div>
        <p className="text-[12px] text-ink-3">The link in your post shows this card on X. Your wallet address stays off the card unless you switch it on.</p>
      </div>
    </Panel>
  );
}
