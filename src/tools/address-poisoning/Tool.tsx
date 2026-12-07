"use client";

import { useState } from "react";
import { ShieldAlert } from "lucide-react";
import { SAMPLE_WALLETS, WalletInput } from "@/components/WalletInput";
import { Answer, Badge, ErrorState, ExternalLink, LoadingRows, Notice, Panel, ShareButton, ShowData, Stat } from "@/components/ui";
import { useFetch, useQueryState } from "@/lib/hooks";
import { cg, isSolAddress } from "@/lib/cg";
import { analyze, parseTransfers, type Attack, type PoisonReport, type Transfer } from "@/lib/poison";

const DAYS = 30;
const MAX_PAGES = 10; // 100 transfers a page

type Page = Parameters<typeof parseTransfers>[0];

async function load(wallet: string) {
  // A minute back and rounded: Coingecko rejects a "to" in its future, and round values cache better.
  const to = Math.floor(Date.now() / 60_000) * 60 - 60;
  const from = to - DAYS * 86_400;
  const transfers: Transfer[] = [];
  let cursor: string | undefined;
  let pages = 0;
  do {
    const r = await cg<Page>(`onchain/networks/solana/wallets/${wallet}/transfers`, { from, to, cursor });
    transfers.push(...parseTransfers(r));
    cursor = r.meta?.next_cursor ?? undefined;
    pages++;
  } while (cursor && pages < MAX_PAGES);
  return { report: analyze(wallet, transfers), complete: !cursor };
}

const nice = (t: number) => new Date(t).toLocaleString("en-US", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
/** "4 transfers: 0.0004 USDC and 0.000004 SOL in all", instead of listing every one. */
function summarize(ts: Transfer[]) {
  if (ts.length <= 2) return ts.map(amt).join(" and ");
  const by = new Map<string, number>();
  for (const t of ts) by.set(t.symbol || "tokens", (by.get(t.symbol || "tokens") ?? 0) + t.amount);
  const parts = [...by].map(([sym, n]) => `${n.toLocaleString("en-US", { maximumSignificantDigits: 6 })} ${sym}`);
  return `${ts.length} tiny transfers (${parts.join(" and ")} in all)`;
}
const amt = (t: Transfer) => `${t.amount.toLocaleString("en-US", { maximumSignificantDigits: 6 })} ${t.symbol || "tokens"}`;
const after = (s: number) => (s < 120 ? `${s} seconds` : s < 7200 ? `${Math.round(s / 60)} minutes` : s < 172_800 ? `${Math.round(s / 3600)} hours` : `${Math.round(s / 86_400)} days`);

export default function AddressPoisoning() {
  const [wallet, setWallet] = useQueryState("wallet", "");
  const valid = isSolAddress(wallet);
  const { data, error, loading, retry } = useFetch(valid ? `poison:${wallet}` : null, () => load(wallet));

  return (
    <div className="flex flex-col gap-5">
      <WalletInput key={wallet} value={wallet} onSubmit={setWallet} cta="Check" sample={SAMPLE_WALLETS.trader} />
      {!wallet && (
        <p className="text-sm text-ink-3">
          Checks the last {DAYS} days of transfers for look-alike addresses: fakes made to match the first and last characters of an address you really use.
        </p>
      )}
      {wallet && !valid && <ErrorState title="That isn't a Solana address" />}
      {error && <ErrorState title="Couldn't load this wallet's transfers" message={error} onRetry={retry} />}
      {loading && <LoadingRows rows={5} />}
      {data && !loading && <Result r={data.report} complete={data.complete} wallet={wallet} />}
    </div>
  );
}

function Result({ r, complete, wallet }: { r: PoisonReport; complete: boolean; wallet: string }) {
  const lost = r.attacks.flatMap((a) => a.lost);
  const window = r.from ? (complete ? `the last ${DAYS} days` : `the last ${r.transfers} transfers, since ${nice(r.from)}`) : `the last ${DAYS} days`;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-1 basis-72">
          {r.transfers === 0 ? (
            <Answer>No transfers in the last {DAYS} days, so there&apos;s nothing to poison.</Answer>
          ) : lost.length ? (
            <Answer tone="bad">
              Money went to a look-alike address: {lost.map(amt).join(", ")}. That address only imitates one you use.
            </Answer>
          ) : r.attacks.length ? (
            <Answer tone="warn">
              {r.attacks.length} look-alike {r.attacks.length === 1 ? "address is" : "addresses are"} targeting this wallet. Nothing has been sent to them yet. Don&apos;t copy
              addresses from your history.
            </Answer>
          ) : (
            <Answer tone="good">No look-alike addresses in {window}.</Answer>
          )}
        </div>
        <ShareButton />
      </div>

      <div className="card grid grid-cols-2 gap-4 p-4 sm:grid-cols-4">
        <Stat label="Transfers checked" value={r.transfers.toLocaleString()} sub={complete ? `last ${DAYS} days` : `since ${r.from ? nice(r.from) : "—"}`} />
        <Stat label="Look-alikes" value={r.attacks.length} tone={r.attacks.length ? "warn" : "good"} sub="fake addresses" />
        <Stat label="Sent to a fake" value={lost.length} tone={lost.length ? "bad" : "good"} sub={lost.length ? "transfers" : "none"} />
        <Stat label="Dust received" value={r.dust.length} sub={r.fakeTokens.length ? `+${r.fakeTokens.length} fake tokens` : "near-zero transfers"} />
      </div>

      {r.attacks.length > 0 && (
        <Notice tone="bad">
          <strong>How this scam works:</strong> the fake address starts and ends like the real one, so it looks identical in a wallet that shortens addresses. It sends you a
          tiny amount so it shows up in your recent activity. Always copy addresses from the source (the exchange, the person, your address book), never from your history.
        </Notice>
      )}

      {r.attacks.map((a) => (
        <AttackCard key={a.fake} a={a} />
      ))}

      {r.fakeTokens.length > 0 && (
        <Panel pad={false} title={`Fake tokens (${r.fakeTokens.length})`}>
          <ul className="divide-y divide-line">
            {r.fakeTokens.slice(0, 10).map((t, i) => (
              <li key={t.tx + i} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
                <Badge tone="bad">Fake {t.symbol}</Badge>
                <span className="num text-ink-2">{amt(t)}</span>
                <span className="text-[12px] text-ink-3">named {t.symbol}, but it isn&apos;t the real token. It&apos;s worthless and often used as bait.</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {!complete && (
        <p className="text-[12px] text-ink-3">
          This wallet is busy, so only its latest {r.transfers.toLocaleString()} transfers were checked.
        </p>
      )}
      <ShowData sources={[`/onchain/networks/solana/wallets/${wallet.slice(0, 4)}…/transfers?from=…&to=… (${DAYS} days)`]} />
    </div>
  );
}

function AttackCard({ a }: { a: Attack }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b-2 border-edge bg-sunken px-4 py-2.5">
        <ShieldAlert className="size-4 text-danger" aria-hidden />
        <span className="eyebrow">{a.imitatesSelf ? "Imitates your own address" : "Imitates an address you've used"}</span>
        {a.lost.length > 0 ? <Badge tone="bad">You sent money to it</Badge> : <Badge tone="warn">Bait only</Badge>}
      </div>
      <div className="flex flex-col gap-3 p-4">
        <AddressLine label="Fake" addr={a.fake} match={a.match} tone="bad" />
        <AddressLine label={a.imitatesSelf ? "You" : "Real"} addr={a.real} match={a.match} tone="good" />
        <p className="text-sm text-ink-2">
          {a.bait.length > 0 ? (
            <>
              Sent you {summarize(a.bait)}
              {a.delay != null && a.delay >= 0 ? `, ${a.bait.length > 2 ? "the first " : ""}${after(a.delay)} after your transfer with the real address` : ""}, so it would show up in your history.
            </>
          ) : (
            "It hasn't sent you anything in this window."
          )}
          {a.lost.length > 0 && <strong className="text-danger"> You sent it {a.lost.map(amt).join(", ")}.</strong>}
        </p>
        {(a.bait.length > 0 || a.lost.length > 0) && (
          <button onClick={() => setOpen(!open)} className="self-start text-[13px] text-ink-2 underline underline-offset-2 hover:text-ink">
            {open ? "Hide transactions" : "Show transactions"}
          </button>
        )}
        {open && (
          <ul className="flex flex-col gap-1 text-[13px]">
            {[...a.bait, ...a.lost].map((t, i) => (
              <li key={t.tx + i} className="flex flex-wrap items-center gap-2">
                <span className="num text-ink-3">{nice(t.at)}</span>
                <span>{t.dir === "in" ? "received" : "sent"} {amt(t)}</span>
                <ExternalLink href={`https://solscan.io/tx/${t.tx}`}>Solscan</ExternalLink>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/** The full address with the copied ends highlighted, so the difference in the middle is obvious. */
function AddressLine({ label, addr, match, tone }: { label: string; addr: string; match: { prefix: number; suffix: number }; tone: "good" | "bad" }) {
  const start = addr.slice(0, match.prefix);
  const mid = addr.slice(match.prefix, addr.length - match.suffix);
  const end = addr.slice(addr.length - match.suffix);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <Badge tone={tone} className="w-14 justify-center">
        {label}
      </Badge>
      <code className="num min-w-0 text-[13px] break-all">
        <mark className="rounded-sm bg-brand px-0.5 text-brand-ink">{start}</mark>
        <span className="text-ink-3">{mid}</span>
        <mark className="rounded-sm bg-brand px-0.5 text-brand-ink">{end}</mark>
      </code>
      {label !== "You" && (
        <ExternalLink href={`https://solscan.io/account/${addr}`} className="text-[12px]">
          Solscan
        </ExternalLink>
      )}
    </div>
  );
}
