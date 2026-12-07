"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { PublicKey } from "@solana/web3.js";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { CheckCircle2, ExternalLink as ExtIcon, Loader2, XCircle } from "lucide-react";
import { SAMPLE_WALLETS, WalletInput } from "@/components/WalletInput";
import { WalletButton } from "@/components/WalletButton";
import { TokenAvatar } from "@/components/TokenPicker";
import { Answer, Badge, Button, Checkbox, ErrorState, LoadingRows, Notice, Panel, ShowData, Stat, cx } from "@/components/ui";
import { useFetch, useQueryState } from "@/lib/hooks";
import { isSolAddress, short, usd } from "@/lib/cg";
import { getTokenAccounts, explorerTx } from "@/lib/solana";
import { getTokensMeta, type TokenMeta } from "@/lib/onchain";
import { findApprovals, holderOf, summarize, type Approval } from "@/lib/approvals";
import { REVOKE_FEE_LAMPORTS, revokeAll } from "@/lib/approvals-exec";
import type { RowStatus } from "@/lib/cleanup-exec";

type Scan = { accounts: number; lamports: number | null; approvals: Approval[]; meta: Map<string, TokenMeta>; metaSource: string | null };

async function scan(connection: ReturnType<typeof useConnection>["connection"], address: string): Promise<Scan> {
  const owner = new PublicKey(address);
  const [read, balance] = await Promise.allSettled([getTokenAccounts(connection, owner), connection.getBalance(owner)]);
  if (read.status === "rejected") throw new Error(`Couldn't read token accounts from Solana: ${read.reason instanceof Error ? read.reason.message : read.reason}`);
  const accounts = read.value;
  // Only tokens someone else has a hold on need names and prices: usually one Coingecko call, often none.
  const mints = [...new Set(accounts.filter((a) => a.delegate || a.closeAuthority).map((a) => a.mint))];
  const meta = mints.length ? await getTokensMeta(mints).catch(() => new Map<string, TokenMeta>()) : new Map<string, TokenMeta>();
  return {
    accounts: accounts.length,
    lamports: balance.status === "fulfilled" ? balance.value : null,
    approvals: findApprovals(accounts, (m) => meta.get(m)?.priceUsd),
    meta,
    metaSource: mints.length ? `/onchain/networks/solana/tokens/multi/${mints.join(",")}` : null,
  };
}

export default function TokenApprovals() {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const [param, setParam] = useQueryState("wallet");
  const [nonce, setNonce] = useState(0);
  const mine = publicKey?.toBase58();
  const address = param || mine || "";
  const valid = isSolAddress(address);
  const key = valid ? `approvals:${address}#${nonce}` : null;
  const { data, error, loading, retry } = useFetch(key, () => scan(connection, address));
  const canAct = !!mine && mine === address;

  return (
    <div className="flex flex-col gap-6">
      {!address && (
        <div className="flex flex-col gap-5 card p-5 sm:p-6">
          <div className="flex flex-col gap-1">
            <p className="font-medium">Connect your wallet, or paste any address, to see who else can move its tokens.</p>
            <p className="text-sm text-ink-3">Checking is read-only. Revoking only happens when you approve it in your wallet.</p>
          </div>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            <WalletButton size="md" />
            <div className="flex-1">
              <WalletInput value="" onSubmit={setParam} cta="Check" sample={SAMPLE_WALLETS.forgotten} />
            </div>
          </div>
        </div>
      )}

      {address && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-ink-3">Wallet</span>
          <span className="num rounded bg-sunken px-2 py-0.5 break-all">{address}</span>
          {param && (
            <button className="text-ink-3 underline underline-offset-2 hover:text-ink" onClick={() => setParam("")}>
              {mine ? "Use my wallet" : "Change"}
            </button>
          )}
        </div>
      )}

      {address && !valid && <ErrorState title="That isn't a Solana address" />}
      {loading && <LoadingRows rows={4} />}
      {error && <ErrorState title="Check failed" message={error} onRetry={retry} />}
      {data && <Result key={key!} address={address} scan={data} canAct={canAct} onRescan={() => setNonce((n) => n + 1)} />}
    </div>
  );
}

const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: n >= 100 ? 2 : 6 });

function Result({ address, scan, canAct, onRescan }: { address: string; scan: Scan; canAct: boolean; onRescan: () => void }) {
  const { connection } = useConnection();
  const wallet = useWallet();
  const { approvals, meta } = scan;
  const s = summarize(approvals);
  // Pre-select everything that can move tokens, plus empty accounts approved to an ordinary wallet:
  // the next payment into them would be takeable, and revoking an empty account costs nothing.
  const [picked, setPicked] = useState<Set<string>>(() => new Set(approvals.filter((a) => a.revocable && (a.risk !== "low" || a.holder === "key")).map((a) => a.id)));
  const [phase, setPhase] = useState<string | null>(null);
  const [statuses, setStatuses] = useState<Record<string, RowStatus>>({});
  const [runError, setRunError] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);
  const revocable = useMemo(() => approvals.filter((a) => a.revocable), [approvals]);
  const chosen = revocable.filter((a) => picked.has(a.id));
  // When one address holds several approvals, explain it once and keep the rest short.
  const firstFor = useMemo(() => {
    const seen = new Map<string, string>();
    for (const a of approvals) if (!seen.has(`${a.to}:${a.risk}`)) seen.set(`${a.to}:${a.risk}`, a.id);
    return seen;
  }, [approvals]);
  const sym = (a: Approval) => meta.get(a.account.mint)?.symbol ?? (a.account.decimals === 0 && a.account.amountRaw === BigInt(1) ? "NFT" : short(a.account.mint));

  const run = async () => {
    if (!wallet.publicKey || !chosen.length) return;
    setRunError(null);
    setPhase("Starting…");
    try {
      await revokeAll({
        connection,
        wallet: { publicKey: wallet.publicKey, signAllTransactions: wallet.signAllTransactions, signTransaction: wallet.signTransaction },
        approvals: chosen,
        onProgress: (p, st) => {
          setPhase(p);
          setStatuses(st);
        },
      });
      setFinished(true);
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setRunError(/rejected/i.test(m) ? "You declined in your wallet. Nothing was sent." : m);
      setStatuses({}); // nothing went out: clear the per-row spinners
    } finally {
      setPhase(null);
    }
  };
  const noFee = scan.lamports != null && scan.lamports < REVOKE_FEE_LAMPORTS;
  const done = Object.values(statuses).filter((x) => x.state === "done").length;
  const failed = Object.values(statuses).filter((x) => x.state === "failed").length;

  return (
    <div className="flex flex-col gap-5">
      <Answer tone={s.high ? "bad" : s.live ? "warn" : "good"}>
        {!approvals.length
          ? `Nobody else can move tokens out of this wallet: none of its ${scan.accounts} token accounts has an approval.`
          : s.live
            ? `${s.live} approval${s.live === 1 ? "" : "s"} let${s.live === 1 ? "s" : ""} someone else move tokens out of this wallet${s.atRiskUsd > 0 ? `: ${usd(s.atRiskUsd)} of them right now` : ""}${s.unpriced ? `${s.atRiskUsd > 0 ? "," : ":"} plus ${s.unpriced} unpriced token${s.unpriced === 1 ? "" : "s"}` : ""}.`
            : "No approval can move tokens out of this wallet right now."}
      </Answer>

      {approvals.length > 0 && (
        <div className="grid grid-cols-2 gap-4 card p-4 sm:grid-cols-4">
          <Stat label="Approvals" value={approvals.length} sub={`on ${scan.accounts} token accounts`} />
          <Stat label="Can move now" value={s.atRiskUsd > 0 ? usd(s.atRiskUsd) : "$0"} tone={s.atRiskUsd > 0 ? "bad" : undefined} sub={s.unpriced ? `+ ${s.unpriced} unpriced` : "at Coingecko prices"} />
          <Stat label="To an ordinary wallet" value={s.ordinaryWallet} tone={s.ordinaryWallet ? "bad" : undefined} sub="anyone with its key" />
          <Stat label="No limit" value={s.unlimited} tone={s.unlimited ? "warn" : undefined} sub="every token, forever" />
        </div>
      )}

      {approvals.length > 0 && (
        <Panel
          pad={false}
          title="Who can move your tokens"
          action={
            canAct && revocable.length > 1 ? (
              <Checkbox
                label="Select all"
                checked={chosen.length === revocable.length}
                indeterminate={chosen.length > 0 && chosen.length < revocable.length}
                onChange={(v) => setPicked(v ? new Set(revocable.map((a) => a.id)) : new Set())}
              />
            ) : undefined
          }
        >
          <ul className="divide-y divide-line">
            {approvals.map((a) => {
              const st = statuses[a.id];
              const m = meta.get(a.account.mint);
              return (
                <li key={a.id} className="flex gap-3 px-4 py-3">
                  {canAct && !a.revocable && <span className="w-4 shrink-0" />}
                  {canAct && a.revocable && (
                    <div className="pt-1">
                      <Checkbox
                        label={`Revoke ${sym(a)}`}
                        checked={picked.has(a.id)}
                        disabled={!!phase || finished}
                        onChange={(v) =>
                          setPicked((p) => {
                            const n = new Set(p);
                            if (v) n.add(a.id);
                            else n.delete(a.id);
                            return n;
                          })
                        }
                      />
                    </div>
                  )}
                  <TokenAvatar src={m?.image} symbol={sym(a)} size={28} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                      <span className="font-medium">{sym(a)}</span>
                      <RiskBadge a={a} />
                      <span className="num text-[12px] text-ink-3">
                        balance {fmt(a.account.uiAmount)}
                        {a.kind === "delegate" && ` · allowed ${a.unlimited ? "no limit" : fmt(a.allowance)}`}
                      </span>
                    </div>
                    <p className="mt-1 text-[13px] text-ink-2">{firstFor.get(`${a.to}:${a.risk}`) === a.id ? explain(a, sym(a)) : again(a, sym(a))}</p>
                    <p className="num mt-1 text-[12px] text-ink-3">
                      {a.kind === "delegate" ? "delegate" : "close authority"}{" "}
                      <a href={`https://solscan.io/account/${a.to}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 underline underline-offset-2 hover:text-ink">
                        {short(a.to)} <ExtIcon className="size-3" aria-hidden />
                      </a>
                      {" · "}
                      {a.holder === "key" ? "an ordinary wallet" : "a program address"}
                    </p>
                    {st && <StatusLine s={st} />}
                  </div>
                  <div className="shrink-0 text-right">
                    {(a.kind === "delegate" ? a.risk !== "locked" : a.risk === "high") && (
                      <>
                        <p className={cx("num font-medium", a.takeable > 0 && a.risk === "high" && "text-danger")}>{a.takeable === 0 ? "$0" : a.valueUsd != null ? usd(a.valueUsd) : "no price"}</p>
                        <p className="num text-[12px] text-ink-3">can move now</p>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </Panel>
      )}

      {runError && <Notice tone="bad">{runError}</Notice>}
      {finished && (
        <Notice tone={failed ? "warn" : "good"}>
          {done} approval{done === 1 ? "" : "s"} revoked{failed ? `, ${failed} couldn't be (reason shown above)` : ""}. {done ? "Those tokens can now only be moved by you." : ""}{" "}
          <button onClick={onRescan} className="underline underline-offset-2">
            Check again
          </button>
        </Notice>
      )}

      {holderOf(address) === "program" && (
        <Notice tone="neutral">This address is controlled by a program (a smart wallet or an app&apos;s vault), not by a private key, so no wallet app can sign for it. Approvals on it can only be revoked through the app that controls it.</Notice>
      )}

      {revocable.length > 0 && !finished && holderOf(address) === "key" && (
        <div className="flex flex-wrap items-center gap-3">
          {canAct && noFee ? (
            <Notice tone="warn">This wallet has no SOL to pay the network fee. Send it a little SOL (0.001 is plenty), then check again to revoke.</Notice>
          ) : canAct ? (
            <>
              <Button variant="primary" onClick={run} loading={!!phase} disabled={!chosen.length}>
                Revoke {chosen.length} approval{chosen.length === 1 ? "" : "s"}
              </Button>
              <span className="text-[13px] text-ink-3">{phase ?? `One transaction${chosen.length > 20 ? " or two" : ""}, simulated first. Costs a fraction of a cent; your tokens don't move.`}</span>
            </>
          ) : (
            <Notice tone="neutral">{wallet.publicKey ? "Switch to this wallet in your wallet app" : "Connect this wallet"} to revoke these approvals.</Notice>
          )}
        </div>
      )}

      {approvals.length > 0 && (
        <Notice tone="neutral">
          Revoking takes the permission back; it never moves your tokens. It also cancels whatever the app was set to do with them, like a limit order, auto-sell or listing, and you can approve again there later. Closing an empty account in{" "}
          <Link href={`/tools/wallet-cleanup?wallet=${address}`} className="underline underline-offset-2">
            Wallet Cleanup
          </Link>{" "}
          removes its approval too.
        </Notice>
      )}

      <ShowData
        sources={[`RPC getTokenAccountsByOwner (${address}) · SPL Token + Token-2022, jsonParsed: delegate, delegatedAmount, closeAuthority`, ...(scan.metaSource ? [scan.metaSource] : [])]}
        raw={approvals.map((a) => ({ account: a.account.pubkey, mint: a.account.mint, kind: a.kind, to: a.to, holder: a.holder, unlimited: a.unlimited, allowance: a.allowance, takeable: a.takeable, valueUsd: a.valueUsd, risk: a.risk }))}
      />
    </div>
  );
}

function RiskBadge({ a }: { a: Approval }) {
  if (a.kind === "close") return <Badge tone={a.risk === "high" ? "bad" : "neutral"}>Close authority</Badge>;
  if (a.risk === "high") return <Badge tone="bad">Ordinary wallet</Badge>;
  if (a.risk === "medium") return <Badge tone="warn">App program</Badge>;
  if (a.risk === "locked") return <Badge>Staked or listed</Badge>;
  return <Badge>Empty account</Badge>;
}

function explain(a: Approval, sym: string) {
  const amount = a.unlimited ? `all of your ${sym}, with no limit` : `up to ${fmt(a.allowance)} ${sym}`;
  if (a.risk === "locked") return "Frozen and delegated, which is how NFT staking and some listings work. Only that app can release it: unstake or delist there.";
  if (a.kind === "close" && a.risk === "high")
    return `Can close this wrapped SOL account with the ${fmt(a.takeable)} SOL still in it, and keep all of it. Only that address can give this power up, so move the SOL out of this account, for example by sending it to another wallet of yours.`;
  if (a.kind === "close") return "Can close this account once it's empty and keep its rent (about 0.002 SOL). It can't touch your tokens, and only it can give this power up.";
  if (a.risk === "low") return `Nothing to take today, but if ${sym} arrives in this account again, the approval still applies.`;
  if (a.risk === "high") return `Whoever holds this wallet's key can move ${amount}, at any time, without asking. Trading bots set these up for auto-sell, and so do wallet drainers. If you don't recognise it, revoke it.`;
  return `A program can move ${amount}, under its own rules: usually a limit order, auto-sell, staking or a listing you set up. If you no longer use that app, revoke it.`;
}

function again(a: Approval, sym: string) {
  const who = a.holder === "key" ? "wallet" : "program";
  if (a.risk === "locked" || a.kind === "close") return `Same ${who} as above.`;
  if (a.risk === "low") return `Same ${who} as above. Nothing to take today, but the approval stays if ${sym} comes back.`;
  return `Same ${who} as above: it can move ${a.unlimited ? `all of your ${sym}, with no limit` : `up to ${fmt(a.allowance)} ${sym}`}.`;
}

function StatusLine({ s }: { s: RowStatus }) {
  if (s.state === "skipped") return null;
  return (
    <p className={cx("mt-1 flex items-center gap-1 text-[12px]", s.state === "done" && "text-accent", s.state === "failed" && "text-danger", (s.state === "working" || s.state === "pending") && "text-ink-2")}>
      {(s.state === "working" || s.state === "pending") && <Loader2 className="size-3 animate-spin" aria-hidden />}
      {s.state === "done" && <CheckCircle2 className="size-3" aria-hidden />}
      {s.state === "failed" && <XCircle className="size-3" aria-hidden />}
      {s.state === "done" ? "Revoked" : s.state === "failed" ? s.error : "In progress"}
      {s.signature && (
        <a href={explorerTx(s.signature)} target="_blank" rel="noopener noreferrer" className="ml-1 underline underline-offset-2">
          view
        </a>
      )}
    </p>
  );
}
