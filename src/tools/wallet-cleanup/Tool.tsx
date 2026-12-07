"use client";

import { useState } from "react";
import { PublicKey } from "@solana/web3.js";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { SAMPLE_WALLETS, WalletInput } from "@/components/WalletInput";
import { WalletButton } from "@/components/WalletButton";
import { ErrorState, LoadingRows, Notice } from "@/components/ui";
import { useFetch, useQueryState } from "@/lib/hooks";
import { cg, isSolAddress, num } from "@/lib/cg";
import { getTokenAccounts, type TokenAccount } from "@/lib/solana";
import { getHoldings, pricingMap } from "@/lib/wallet-data";
import { getTokensMeta, type TokenMeta } from "@/lib/onchain";
import { BURN_HARD_CAP_USD, type Pricing, type SaleQuote } from "@/lib/cleanup";
import { getQuote, isNoRoute } from "@/lib/jupiter";
import { mapLimit } from "@/lib/async";
import { CleanupView } from "./CleanupView";

export type ScanResult = {
  accounts: TokenAccount[];
  pricing: Map<string, Pricing> | null;
  pricingTruncated: boolean;
  solUsd: number | null;
  /** Live sell quotes (into SOL) for small balances, keyed by token account. */
  sales: Map<string, SaleQuote>;
  scannedAt: number;
};

const WSOL = "So11111111111111111111111111111111111111112";
const MAX_QUOTES = 60;

/** Quote every small, non-empty balance into SOL: proof of whether it can really be sold. */
async function quoteSales(accounts: TokenAccount[], pricing: Map<string, Pricing> | null) {
  const candidates = accounts
    .filter((a) => a.amountRaw > BigInt(0) && a.mint !== WSOL && !a.frozen && !a.blockingExtensions.length && !(a.decimals === 0 && a.amountRaw <= BigInt(1)))
    .filter((a) => {
      const v = pricing?.get(a.mint)?.valueUsd;
      return v == null || v <= BURN_HARD_CAP_USD;
    })
    // Unpriced tokens first: without a quote they can't be sold or burned at all.
    .sort((a, b) => Number(pricing?.get(a.mint)?.valueUsd != null) - Number(pricing?.get(b.mint)?.valueUsd != null))
    .slice(0, MAX_QUOTES);
  const results = await mapLimit(candidates, 4, (a) => getQuote(a.mint, a.amountRaw, { slippageBps: 300 }));
  const sales = new Map<string, SaleQuote>();
  results.forEach((r, i) => {
    if (r.status === "fulfilled") sales.set(candidates[i].pubkey, { ok: true, lamports: Number(r.value.outAmount) });
    // Only Jupiter's definitive "no route" counts; a failed check proves nothing, so the row stays unquoted.
    else if (isNoRoute(r.reason)) sales.set(candidates[i].pubkey, { ok: false, error: (r.reason as Error).message });
  });
  return sales;
}

async function scan(connection: ReturnType<typeof useConnection>["connection"], address: string): Promise<ScanResult> {
  const [accounts, holdings, price] = await Promise.allSettled([
    getTokenAccounts(connection, new PublicKey(address)),
    getHoldings(address, 10),
    cg<{ solana?: { usd?: number } }>("simple/price", { ids: "solana", vs_currencies: "usd" }),
  ]);
  if (accounts.status === "rejected") throw new Error(`Couldn't read token accounts from Solana: ${accounts.reason instanceof Error ? accounts.reason.message : accounts.reason}`);
  // Names, logos, and a second price source for tokens the balances endpoint doesn't cover.
  const meta = await getTokensMeta(accounts.value.map((a) => a.mint)).catch(() => new Map<string, TokenMeta>());
  const pricing = holdings.status === "fulfilled" ? mergePricing(pricingMap(holdings.value.holdings), meta, accounts.value) : null;
  const sales = await quoteSales(accounts.value, pricing).catch(() => new Map<string, SaleQuote>());
  return {
    sales,
    accounts: accounts.value,
    pricing,
    pricingTruncated: holdings.status === "fulfilled" && holdings.value.truncated,
    solUsd: price.status === "fulfilled" ? num(price.value.solana?.usd) || null : null,
    scannedAt: Date.now(),
  };
}

function mergePricing(base: Map<string, Pricing>, meta: Map<string, TokenMeta>, accounts: TokenAccount[]) {
  const out = new Map(base);
  for (const a of accounts) {
    const m = meta.get(a.mint);
    if (!m) continue;
    const existing = out.get(a.mint);
    if (existing) out.set(a.mint, { ...existing, image: existing.image ?? m.image, name: existing.name === "Unknown" ? m.name : existing.name });
    else
      out.set(a.mint, {
        symbol: m.symbol,
        name: m.name,
        image: m.image,
        priceUsd: m.priceUsd,
        valueUsd: m.priceUsd == null ? null : m.priceUsd * a.uiAmount,
        reserveUsd: m.liquidityUsd,
      });
  }
  return out;
}

export default function WalletCleanup() {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const [param, setParam] = useQueryState("wallet");
  const [nonce, setNonce] = useState(0);
  const mine = publicKey?.toBase58();
  const address = param || mine || "";
  const valid = isSolAddress(address);
  const key = valid ? `${address}#${nonce}` : null;
  const { data, error, loading, retry } = useFetch(key, () => scan(connection, address));
  const canAct = !!mine && mine === address;

  return (
    <div className="flex flex-col gap-6">
      {!address && (
        <div className="flex flex-col gap-5 card p-5 sm:p-6">
          <div className="flex flex-col gap-1">
            <p className="font-medium">Connect the wallet you want to clean, or paste any address to see how much SOL it could recover.</p>
            <p className="text-sm text-ink-3">Scanning is read-only. Nothing happens until you review and approve it in your wallet.</p>
          </div>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            <WalletButton size="md" />
            <div className="flex-1">
              <WalletInput value="" onSubmit={setParam} cta="Preview" sample={SAMPLE_WALLETS.trader} />
            </div>
          </div>
          <HowItWorks />
        </div>
      )}

      {address && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-ink-3">Wallet</span>
          <span className="num rounded bg-sunken px-2 py-0.5">{address}</span>
          {param && (
            <button className="text-ink-3 underline underline-offset-2 hover:text-ink" onClick={() => setParam("")}>
              {mine ? "Use my wallet" : "Change"}
            </button>
          )}
        </div>
      )}

      {address && !valid && <ErrorState title="That isn't a Solana address" />}
      {valid && !canAct && (
        <Notice tone="neutral">
          Preview mode: you can see what this wallet could recover. {mine ? "Switch to this wallet in your wallet app" : "Connect this wallet"} to clean it.
        </Notice>
      )}
      {loading && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-ink-3">Reading every token account, pricing each token and getting live sell quotes for small balances…</p>
          <LoadingRows rows={6} />
        </div>
      )}
      {error && <ErrorState title="Scan failed" message={error} onRetry={retry} />}
      {data && <CleanupView key={key!} address={address} scan={data} canAct={canAct} onRescan={() => setNonce((n) => n + 1)} />}
    </div>
  );
}

function HowItWorks() {
  return (
    <ol className="grid gap-3 border-t border-line pt-5 text-sm sm:grid-cols-3">
      {[
        ["Scan", "Every token account is listed and priced with Coingecko data. Empty accounts are selected for you."],
        ["Choose", "Pick exactly which to close, burn or sell. Anything worth more than your limit is locked."],
        ["Approve", "Each transaction is simulated first. Your wallet shows what it signs, and SOL comes back right away."],
      ].map(([t, d], i) => (
        <li key={t} className="flex gap-3">
          <span className="num flex size-6 shrink-0 items-center justify-center rounded-full bg-sunken text-[12px] font-semibold">{i + 1}</span>
          <div>
            <p className="font-medium">{t}</p>
            <p className="text-ink-3">{d}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
