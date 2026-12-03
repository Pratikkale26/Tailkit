"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { CheckCircle2, Loader2, Lock, RotateCw, Search, Shield, ShieldOff, XCircle } from "lucide-react";
import { TokenAvatar } from "@/components/TokenPicker";
import { Answer, Badge, Button, Checkbox, CopyButton, EmptyState, Modal, Notice, Panel, Segmented, Select, ShowData, Stat, cx } from "@/components/ui";
import { KIND_LABEL, allowedActions, classify, lamportsBack, BURN_HARD_CAP_USD, type Action, type Kind, type Row } from "@/lib/cleanup";
import { executePlan, type Progress, type RowStatus } from "@/lib/cleanup-exec";
import { LAMPORTS, explorerTx, sol } from "@/lib/solana";
import { short, usd } from "@/lib/cg";
import type { ScanResult } from "./Tool";

const ACTION_LABEL: Record<Action, string> = { close: "Close", burn: "Burn & close", sell: "Sell & close", unwrap: "Unwrap", skip: "Skip" };
const KIND_ORDER: Kind[] = ["empty", "dust", "unpriced", "wsol", "valuable", "nft", "blocked"];
type Filter = "all" | "empty" | "dust" | "unpriced" | "wsol" | "locked";

const PROTECTED_KEY = "tailkit:protected-mints";
function loadProtected(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(PROTECTED_KEY) || "[]"));
  } catch {
    return new Set();
  }
}

export function CleanupView({ address, scan, canAct, onRescan }: { address: string; scan: ScanResult; canAct: boolean; onRescan: () => void }) {
  const { connection } = useConnection();
  const wallet = useWallet();

  // Settings
  const [dustUsd, setDustUsd] = useState("1");
  const [slippage, setSlippage] = useState("300");
  const [protectedMints, setProtectedMints] = useState<Set<string>>(loadProtected);
  // Table controls
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"type" | "value" | "name">("type");
  // Choices
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [actions, setActions] = useState<Record<string, Action>>({});
  // Flow
  const [reviewOpen, setReviewOpen] = useState(false);
  const [ack, setAck] = useState(false);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [finished, setFinished] = useState<Record<string, RowStatus> | null>(null);

  const rows = useMemo(() => {
    const pricingFailed = scan.pricing === null;
    return scan.accounts.map((a) => {
      const r = classify(a, scan.pricing?.get(a.mint), Number(dustUsd), scan.sales.get(a.pubkey), scan.solUsd);
      if (pricingFailed && a.amountRaw > BigInt(0) && r.kind !== "wsol" && r.kind !== "blocked")
        return { ...r, kind: "valuable" as Kind, canBurn: false, canSell: false, defaultAction: "skip" as Action, reason: "Prices couldn't be loaded, so accounts holding tokens are protected. Try scanning again." };
      if (protectedMints.has(a.mint) && r.kind !== "blocked") return { ...r, kind: "valuable" as Kind, canBurn: false, canSell: false, defaultAction: "skip" as Action, reason: "You protected this token." };
      return r;
    });
  }, [scan, dustUsd, protectedMints]);

  const isSelected = (r: Row) => (selected[r.pubkey] ?? r.kind === "empty") && allowedActions(r).length > 1;
  const actionOf = (r: Row): Action => {
    const a = actions[r.pubkey] ?? r.defaultAction;
    return allowedActions(r).includes(a) ? a : allowedActions(r)[0];
  };

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: rows.length, empty: 0, dust: 0, unpriced: 0, wsol: 0, locked: 0 };
    for (const r of rows) {
      if (r.kind === "empty" || r.kind === "dust" || r.kind === "unpriced" || r.kind === "wsol") c[r.kind]++;
      else c.locked++;
    }
    return c;
  }, [rows]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows
      .filter((r) => filter === "all" || (filter === "locked" ? ["valuable", "nft", "blocked"].includes(r.kind) : r.kind === filter))
      .filter((r) => !q || r.symbol.toLowerCase().includes(q) || r.name.toLowerCase().includes(q) || r.mint.toLowerCase().includes(q))
      .sort((a, b) =>
        sort === "value"
          ? (b.valueUsd ?? -1) - (a.valueUsd ?? -1)
          : sort === "name"
            ? a.symbol.localeCompare(b.symbol)
            : KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || (b.valueUsd ?? -1) - (a.valueUsd ?? -1),
      );
  }, [rows, filter, query, sort]);

  const plan = rows.filter(isSelected).map((row) => ({ row, action: actionOf(row) })).filter((p) => p.action !== "skip");
  const totalRent = rows.reduce((s, r) => s + r.lamports, 0);
  const recoverable = rows.filter((r) => allowedActions(r).length > 1).reduce((s, r) => s + r.lamports, 0);
  const planLamports = plan.reduce((s, p) => s + lamportsBack(p.row, p.action), 0);
  const saleUsd = plan.filter((p) => p.action === "sell").reduce((s, p) => s + (p.row.valueUsd ?? 0), 0);
  const burns = plan.filter((p) => p.action === "burn");
  const sells = plan.filter((p) => p.action === "sell");
  const nonSell = plan.length - sells.length;
  const estTxs = Math.ceil(nonSell / 24) + sells.length;
  const estFeeLamports = Math.ceil(nonSell / 24) * 10_000 + sells.length * 60_000;
  const solUsd = scan.solUsd;
  const toUsd = (lamports: number) => (solUsd ? usd((lamports / LAMPORTS) * solUsd) : "");

  const setMany = (rs: Row[], v: boolean) => setSelected((s) => ({ ...s, ...Object.fromEntries(rs.filter((r) => allowedActions(r).length > 1).map((r) => [r.pubkey, v])) }));
  const toggleProtect = (mint: string) => {
    const next = new Set(protectedMints);
    if (next.has(mint)) next.delete(mint);
    else next.add(mint);
    setProtectedMints(next);
    try {
      localStorage.setItem(PROTECTED_KEY, JSON.stringify([...next]));
    } catch {}
  };

  const run = async () => {
    if (!wallet.publicKey) return;
    setReviewOpen(false);
    setRunning(true);
    setRunError(null);
    try {
      const statuses = await executePlan({
        connection,
        wallet: { publicKey: wallet.publicKey, signAllTransactions: wallet.signAllTransactions, signTransaction: wallet.signTransaction },
        plan,
        slippageBps: Number(slippage),
        onProgress: setProgress,
      });
      setFinished(statuses);
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setRunError(/rejected/i.test(m) ? "You declined in your wallet. Nothing was sent." : m);
    } finally {
      setRunning(false);
    }
  };

  if (finished) return <Receipt address={address} rows={rows} plan={plan} statuses={finished} solUsd={solUsd} onRescan={onRescan} />;

  const allVisibleSelectable = visible.filter((r) => allowedActions(r).length > 1);
  const allVisibleSelected = allVisibleSelectable.length > 0 && allVisibleSelectable.every(isSelected);
  const someVisibleSelected = allVisibleSelectable.some(isSelected);

  return (
    <div className="flex flex-col gap-5">
      <Answer tone={recoverable > 0 ? "good" : undefined}>
        {rows.length === 0
          ? "This wallet has no token accounts. Nothing to clean."
          : recoverable > 0
            ? `${sol(recoverable)}${solUsd ? ` (${toUsd(recoverable)})` : ""} can come back from ${rows.filter((r) => allowedActions(r).length > 1).length} accounts.`
            : "Nothing to recover: every account holds something worth keeping."}
      </Answer>

      <div className="grid grid-cols-2 gap-4 rounded-lg border border-line bg-surface p-4 sm:grid-cols-4">
        <Stat label="Token accounts" value={rows.length.toLocaleString()} />
        <Stat label="SOL locked as rent" value={sol(totalRent)} sub={toUsd(totalRent)} />
        <Stat label="Empty accounts" value={counts.empty} />
        <Stat label="Dust & unpriced" value={counts.dust + counts.unpriced} />
      </div>

      {scan.pricing === null && <Notice tone="warn">Coingecko prices couldn&apos;t be loaded, so only empty accounts can be closed. Rescan to try again.</Notice>}
      {scan.pricingTruncated && <Notice tone="neutral">This wallet holds a very large number of tokens. The least valuable ones beyond the first 1,000 are treated as unpriced; check them before burning.</Notice>}

      {/* Settings */}
      <Panel title="Settings">
        <div className="grid gap-5 sm:grid-cols-3">
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-medium text-ink-2">Dust limit</span>
            <Segmented
              size="sm"
              value={dustUsd}
              onChange={setDustUsd}
              options={[
                { id: "0.1", label: "$0.10" },
                { id: "0.5", label: "$0.50" },
                { id: "1", label: "$1" },
                { id: "5", label: "$5" },
              ]}
            />
            <span className="text-[12px] text-ink-3">Tokens worth more than this are locked. Burning is never allowed above ${BURN_HARD_CAP_USD}.</span>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-medium text-ink-2">Max slippage when selling</span>
            <Segmented
              size="sm"
              value={slippage}
              onChange={setSlippage}
              options={[
                { id: "100", label: "1%" },
                { id: "300", label: "3%" },
                { id: "500", label: "5%" },
                { id: "1000", label: "10%" },
              ]}
            />
            <span className="text-[12px] text-ink-3">Dust pools are thin; low slippage may fail to sell.</span>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-medium text-ink-2">Protected tokens</span>
            <p className="text-[12px] text-ink-3">
              {protectedMints.size ? `${protectedMints.size} token${protectedMints.size > 1 ? "s" : ""} never touched on this device.` : "Use the shield on any row to make sure it's never touched."}
            </p>
            {protectedMints.size > 0 && (
              <button
                className="self-start text-[12px] text-ink-2 underline underline-offset-2 hover:text-ink"
                onClick={() => {
                  setProtectedMints(new Set());
                  try {
                    localStorage.removeItem(PROTECTED_KEY);
                  } catch {}
                }}
              >
                Clear protected list
              </button>
            )}
          </div>
        </div>
      </Panel>

      {/* Table */}
      <Panel pad={false}>
        <div className="flex flex-col gap-3 border-b border-line p-3 lg:flex-row lg:items-center">
          <div className="flex gap-1 overflow-x-auto">
            {(
              [
                ["all", "All"],
                ["empty", "Empty"],
                ["dust", "Dust"],
                ["unpriced", "No price"],
                ["wsol", "Wrapped SOL"],
                ["locked", "Locked"],
              ] as [Filter, string][]
            )
              .filter(([id]) => id === "all" || counts[id] > 0)
              .map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => setFilter(id)}
                  aria-pressed={filter === id}
                  className={cx("rounded-md px-2.5 py-1.5 text-[13px] font-medium whitespace-nowrap", filter === id ? "bg-ink text-paper" : "text-ink-2 hover:bg-sunken")}
                >
                  {label} <span className="num opacity-70">{counts[id]}</span>
                </button>
              ))}
          </div>
          <div className="flex gap-2 lg:ml-auto">
            <div className="relative flex-1 lg:w-52 lg:flex-none">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-3" aria-hidden />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter by name or mint"
                aria-label="Filter tokens"
                className="h-8 w-full rounded-md border border-line-strong bg-surface pr-2 pl-8 text-[13px] outline-none focus:border-accent"
              />
            </div>
            <Select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className="h-8 text-[13px]" aria-label="Sort">
              <option value="type">Sort: type</option>
              <option value="value">Sort: value</option>
              <option value="name">Sort: name</option>
            </Select>
          </div>
        </div>

        {visible.length === 0 ? (
          <div className="p-4">
            <EmptyState title={rows.length ? "Nothing matches this filter" : "No token accounts"} />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm sm:min-w-[720px]">
              <thead>
                <tr className="border-b border-line text-left text-[12px] text-ink-3">
                  <th className="w-10 py-2 pl-4">
                    <Checkbox
                      label="Select all visible"
                      checked={allVisibleSelected}
                      indeterminate={!allVisibleSelected && someVisibleSelected}
                      disabled={!canAct || running || allVisibleSelectable.length === 0}
                      onChange={(v) => setMany(allVisibleSelectable, v)}
                    />
                  </th>
                  <th className="py-2 font-medium">Token</th>
                  <th className="hidden py-2 pl-4 text-right font-medium sm:table-cell">Balance</th>
                  <th className="hidden py-2 pl-4 text-right font-medium sm:table-cell">Value</th>
                  <th className="hidden py-2 pl-4 text-right font-medium sm:table-cell">SOL back</th>
                  <th className="hidden py-2 pl-4 font-medium sm:table-cell">Action</th>
                  <th className="w-10 py-2 pr-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {visible.map((r) => {
                  const acts = allowedActions(r);
                  const locked = acts.length <= 1;
                  const sel = isSelected(r);
                  const st = progress?.statuses[r.pubkey];
                  const actionControl = locked ? (
                    <span className="text-[13px] text-ink-3">Kept</span>
                  ) : (
                    <Select
                      value={actionOf(r)}
                      disabled={!canAct || running}
                      onChange={(e) => {
                        const a = e.target.value as Action;
                        setActions((s) => ({ ...s, [r.pubkey]: a }));
                        setSelected((s) => ({ ...s, [r.pubkey]: a !== "skip" }));
                      }}
                      className="h-8 w-36 text-[13px]"
                      aria-label={`Action for ${r.symbol}`}
                    >
                      {acts.map((a) => (
                        <option key={a} value={a}>
                          {ACTION_LABEL[a]}
                        </option>
                      ))}
                    </Select>
                  );
                  return (
                    <tr key={r.pubkey} className={cx("align-top", sel && "bg-accent-soft/40")}>
                      <td className="py-3 pl-4">
                        {locked ? (
                          <Lock className="mt-0.5 size-4 text-ink-3" aria-label="Locked" />
                        ) : (
                          <Checkbox label={`Select ${r.symbol}`} checked={sel} disabled={!canAct || running} onChange={(v) => setSelected((s) => ({ ...s, [r.pubkey]: v }))} />
                        )}
                      </td>
                      <td className="py-2.5">
                        <div className="flex items-start gap-2.5">
                          <TokenAvatar src={r.image} symbol={r.symbol} size={24} />
                          <div className="min-w-0">
                            <p className="flex flex-wrap items-center gap-1.5 font-medium">
                              {r.symbol}
                              <Badge tone={r.kind === "empty" ? "good" : r.kind === "valuable" || r.kind === "blocked" || r.kind === "nft" ? "neutral" : "warn"}>{KIND_LABEL[r.kind]}</Badge>
                              {r.program === "token2022" && <Badge>Token-2022</Badge>}
                            </p>
                            <p className="num flex items-center text-[11px] text-ink-3">
                              {short(r.mint)}
                              <CopyButton text={r.mint} label="mint" className="ml-1" />
                            </p>
                            {r.kind !== "empty" && <p className="max-w-md text-[12px] text-ink-3">{r.reason}</p>}
                            {/* Phones: the hidden columns, condensed under the token. */}
                            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 sm:hidden">
                              <span className="num text-[12px] text-ink-2">
                                {r.kind !== "empty" && <>{r.valueUsd == null ? "no price" : usd(r.valueUsd)} · </>}
                                {!locked && <span className="text-accent">+{(r.lamports / LAMPORTS).toFixed(5)} SOL</span>}
                              </span>
                              {!locked && actionControl}
                            </div>
                            {st && <StatusLine s={st} />}
                          </div>
                        </div>
                      </td>
                      <td className="num hidden py-2.5 pl-4 text-right whitespace-nowrap sm:table-cell">{r.amountRaw === BigInt(0) ? "0" : r.uiAmount.toLocaleString(undefined, { maximumFractionDigits: 4 })}</td>
                      <td className="num hidden py-2.5 pl-4 text-right whitespace-nowrap sm:table-cell">{r.valueUsd == null ? <span className="text-ink-3">—</span> : usd(r.valueUsd)}</td>
                      <td className="num hidden py-2.5 pl-4 text-right whitespace-nowrap text-accent sm:table-cell">{locked ? <span className="text-ink-3">—</span> : `+${(r.lamports / LAMPORTS).toFixed(5)}`}</td>
                      <td className="hidden py-2 pl-4 sm:table-cell">
                        {actionControl}
                      </td>
                      <td className="py-2.5 pr-3">
                        {r.kind !== "blocked" && r.kind !== "empty" && r.kind !== "wsol" && (
                          <button
                            onClick={() => toggleProtect(r.mint)}
                            title={protectedMints.has(r.mint) ? "Stop protecting this token" : "Protect: never touch this token"}
                            aria-label={protectedMints.has(r.mint) ? `Unprotect ${r.symbol}` : `Protect ${r.symbol}`}
                            className="rounded p-1 text-ink-3 hover:bg-sunken hover:text-ink"
                          >
                            {protectedMints.has(r.mint) ? <ShieldOff className="size-4" /> : <Shield className="size-4" />}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {runError && <Notice tone="bad">{runError}</Notice>}

      {/* Action bar */}
      <div className="sticky bottom-3 z-10 flex flex-col gap-3 rounded-lg border border-line-strong bg-surface p-3 sm:flex-row sm:items-center">
        {running ? (
          <p className="flex items-center gap-2 text-sm font-medium">
            <Loader2 className="size-4 animate-spin" aria-hidden /> {progress?.phase ?? "Working…"}
          </p>
        ) : (
          <div className="text-sm">
            <p className="font-medium">
              {plan.length ? `${plan.length} selected` : "Nothing selected"}
              {plan.length > 0 && (
                <span className="num text-accent">
                  {" "}
                  · +{sol(planLamports)}
                  {sells.length > 0 && ` + ~${usd(saleUsd)} from sales`}
                </span>
              )}
            </p>
            {plan.length > 0 && <p className="text-[12px] text-ink-3">About {estTxs} transaction{estTxs > 1 ? "s" : ""} · network fees ≈ {sol(estFeeLamports, 5)}</p>}
          </div>
        )}
        <div className="flex gap-2 sm:ml-auto">
          <Button size="sm" variant="ghost" onClick={onRescan} disabled={running}>
            <RotateCw className="size-3.5" aria-hidden /> Rescan
          </Button>
          {canAct ? (
            <Button
              variant="primary"
              disabled={!plan.length || running}
              onClick={() => {
                setAck(false);
                setReviewOpen(true);
              }}
            >
              Review {plan.length || ""}
            </Button>
          ) : (
            <span className="self-center text-[13px] text-ink-3">Connect this wallet to clean it</span>
          )}
        </div>
      </div>

      <Modal
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        title="Review before you sign"
        wide
        footer={
          <>
            <Button variant="ghost" onClick={() => setReviewOpen(false)}>
              Back
            </Button>
            <Button variant="primary" disabled={burns.length > 0 && !ack} onClick={run}>
              Approve in wallet
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4 text-sm">
          <ul className="flex flex-col gap-2">
            {(["close", "unwrap", "sell", "burn"] as Action[]).map((a) => {
              const items = plan.filter((p) => p.action === a);
              if (!items.length) return null;
              return (
                <li key={a} className="rounded-md border border-line p-3">
                  <p className="font-medium">
                    {ACTION_LABEL[a]}: {items.length} account{items.length > 1 ? "s" : ""}
                  </p>
                  <p className="num mt-1 text-[12px] break-words text-ink-3">
                    {items
                      .slice(0, 12)
                      .map((p) => p.row.symbol)
                      .join(", ")}
                    {items.length > 12 && ` and ${items.length - 12} more`}
                  </p>
                </li>
              );
            })}
          </ul>
          <dl className="grid grid-cols-2 gap-y-1.5 rounded-md bg-sunken p-3">
            <dt className="text-ink-3">SOL coming back</dt>
            <dd className="num text-right text-accent">
              +{sol(planLamports)} {toUsd(planLamports) && `(${toUsd(planLamports)})`}
            </dd>
            {sells.length > 0 && (
              <>
                <dt className="text-ink-3">From sales (estimate)</dt>
                <dd className="num text-right">~{usd(saleUsd)}</dd>
              </>
            )}
            <dt className="text-ink-3">Network fees (estimate)</dt>
            <dd className="num text-right">−{sol(estFeeLamports, 5)}</dd>
            <dt className="text-ink-3">Wallet approvals</dt>
            <dd className="num text-right">{sells.length && nonSell ? 2 : 1}</dd>
          </dl>
          <Notice tone="neutral">Every transaction is simulated before your wallet opens. If one fails, the rest still go through and you&apos;ll see exactly which.</Notice>
          {burns.length > 0 && (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-md border border-warn/40 bg-warn-soft p-3">
              <input type="checkbox" className="mt-0.5 size-4 accent-[var(--accent)]" checked={ack} onChange={(e) => setAck(e.target.checked)} />
              <span>
                Burning permanently destroys {burns.length} token{burns.length > 1 ? "s" : ""}. I&apos;ve checked {burns.length > 1 ? "they're" : "it's"} worthless.
              </span>
            </label>
          )}
        </div>
      </Modal>

      <ShowData sources={[`RPC getTokenAccountsByOwner (${address}) · SPL Token + Token-2022`, `/onchain/wallets/${address}/balances?networks=solana&sort=value_usd_desc`, "/simple/price?ids=solana&vs_currencies=usd"]} />
    </div>
  );
}

function StatusLine({ s }: { s: RowStatus }) {
  if (s.state === "skipped" || s.state === "pending") return s.state === "pending" ? <p className="mt-1 text-[12px] text-ink-3">Waiting…</p> : null;
  return (
    <p className={cx("mt-1 flex items-center gap-1 text-[12px]", s.state === "done" && "text-accent", s.state === "failed" && "text-danger", s.state === "working" && "text-ink-2")}>
      {s.state === "working" && <Loader2 className="size-3 animate-spin" aria-hidden />}
      {s.state === "done" && <CheckCircle2 className="size-3" aria-hidden />}
      {s.state === "failed" && <XCircle className="size-3" aria-hidden />}
      {s.state === "done" ? "Done" : s.state === "failed" ? s.error : "In progress"}
      {s.signature && (
        <a href={explorerTx(s.signature)} target="_blank" rel="noopener noreferrer" className="ml-1 underline underline-offset-2">
          view
        </a>
      )}
    </p>
  );
}

function Receipt({
  address,
  rows,
  plan,
  statuses,
  solUsd,
  onRescan,
}: {
  address: string;
  rows: Row[];
  plan: { row: Row; action: Action }[];
  statuses: Record<string, RowStatus>;
  solUsd: number | null;
  onRescan: () => void;
}) {
  const done = plan.filter((p) => statuses[p.row.pubkey]?.state === "done");
  const failed = plan.filter((p) => statuses[p.row.pubkey]?.state === "failed");
  const rentBack = done.filter((p) => statuses[p.row.pubkey]?.closed).reduce((s, p) => s + lamportsBack(p.row, p.action), 0);
  const sold = done.reduce((s, p) => s + (statuses[p.row.pubkey]?.soldForLamports ?? 0), 0);
  const total = rentBack + sold;
  const lossTokens = done.filter((p) => p.action === "sell" || p.action === "burn");

  const csv = () => {
    const lines = [["token", "mint", "token_account", "action", "status", "sol_back", "value_usd_at_scan", "signature"].join(",")];
    for (const p of plan) {
      const s = statuses[p.row.pubkey];
      lines.push(
        [p.row.symbol, p.row.mint, p.row.pubkey, p.action, s?.state ?? "", s?.state === "done" ? (((s.closed ? lamportsBack(p.row, p.action) : 0) + (s.soldForLamports ?? 0)) / LAMPORTS).toFixed(9) : "0", p.row.valueUsd ?? "", s?.signature ?? ""]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(","),
      );
    }
    const blob = new Blob([lines.join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `tailkit-cleanup-${address.slice(0, 6)}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="flex flex-col gap-5">
      <Answer tone={done.length ? "good" : "bad"}>
        {done.length
          ? `Recovered ${sol(total)}${solUsd ? ` (${usd((total / LAMPORTS) * solUsd)})` : ""} from ${done.length} account${done.length > 1 ? "s" : ""}.`
          : "Nothing was changed."}
      </Answer>
      {failed.length > 0 && <Notice tone="warn">{failed.length} couldn&apos;t be processed. They&apos;re listed below with the reason; you can rescan and try them again.</Notice>}
      <Panel title="Receipt" pad={false}>
        <ul className="divide-y divide-line">
          {plan.map((p) => {
            const s = statuses[p.row.pubkey];
            return (
              <li key={p.row.pubkey} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
                {s?.state === "done" ? <CheckCircle2 className="size-4 text-accent" aria-label="done" /> : <XCircle className="size-4 text-danger" aria-label="failed" />}
                <span className="font-medium">{p.row.symbol}</span>
                <span className="text-ink-3">{ACTION_LABEL[p.action]}</span>
                {s?.state === "failed" && <span className="text-[12px] text-danger">{s.error}</span>}
                <span className="ml-auto flex items-center gap-3">
                  {s?.state === "done" && <span className="num text-accent">+{(((s.closed ? lamportsBack(p.row, p.action) : 0) + (s.soldForLamports ?? 0)) / LAMPORTS).toFixed(5)} SOL</span>}
                  {s?.signature && (
                    <a href={explorerTx(s.signature)} target="_blank" rel="noopener noreferrer" className="text-[12px] text-ink-2 underline underline-offset-2">
                      Solscan
                    </a>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      </Panel>
      <div className="flex flex-wrap gap-2">
        <Button onClick={csv}>Download receipt (CSV)</Button>
        {lossTokens.length > 0 && (
          <Link href={`/tools/wallet-xray?wallet=${address}&tab=loss`} className="inline-flex h-10 items-center rounded-md bg-accent px-4 text-sm font-medium text-accent-ink hover:brightness-110">
            Generate loss report for these tokens
          </Link>
        )}
        <Button variant="ghost" onClick={onRescan}>
          <RotateCw className="size-4" aria-hidden /> Scan again
        </Button>
      </div>
      <p className="text-[12px] text-ink-3">{rows.length} accounts were scanned. Values are from the moment of the scan.</p>
    </div>
  );
}
