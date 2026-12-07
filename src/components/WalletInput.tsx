"use client";

import { useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { ArrowRight, Wallet } from "lucide-react";
import { Button } from "./ui";
import { isSolAddress, short } from "@/lib/cg";

/** Public wallets that show each tool doing something, so nobody is stuck at an empty box. */
export const SAMPLE_WALLETS = {
  trader: { label: "an active trader", address: "DQ1hRWB9vxw26eTMkQqxDohskhzqhNER8twP21bfQcH2" },
  collector: { label: "an NFT collector", address: "CxBhuJwhVgNMc7yjnRx3XFAsTnnbYDc2bhAGSaLBjNqZ" },
  // A keypair wallet untouched since Sep 2025 that still lets an ordinary wallet move its JUP, and any USDC or USDT it receives.
  forgotten: { label: "a dormant trader", address: "8ADf5NWxTfAoJUnSRbRbQGnxg3eUidP2RLh9cJctkoNq" },
} as const;

type Sample = (typeof SAMPLE_WALLETS)[keyof typeof SAMPLE_WALLETS];

/** Paste any wallet address, use the connected one, or try a sample. */
export function WalletInput({ value, onSubmit, cta = "Scan", sample }: { value: string; onSubmit: (addr: string) => void; cta?: string; sample?: Sample }) {
  const { publicKey } = useWallet();
  const { setVisible } = useWalletModal();
  const [text, setText] = useState(value);
  const [err, setErr] = useState<string | null>(null);
  const mine = publicKey?.toBase58();

  const submit = (v = text) => {
    const t = v.trim();
    if (!isSolAddress(t)) return setErr("That doesn't look like a Solana address.");
    setErr(null);
    onSubmit(t);
  };

  return (
    <div className="flex flex-col gap-2">
      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Paste any Solana wallet address"
          spellCheck={false}
          autoComplete="off"
          aria-invalid={!!err}
          aria-label="Wallet address"
          className="num h-11 w-full field px-3 text-sm text-ink outline-none placeholder:font-sans placeholder:text-ink-3 focus:shadow-[3px_3px_0_0_var(--brand)] aria-[invalid=true]:border-danger"
        />
        <Button type="submit" variant="primary" size="lg" className="h-11">
          {cta} <ArrowRight className="size-4" aria-hidden />
        </Button>
      </form>
      {err && <p className="text-[13px] text-danger">{err}</p>}
      <div className="flex flex-wrap items-center gap-2 text-[13px] text-ink-3">
        {mine ? (
          <button
            type="button"
            onClick={() => {
              setText(mine);
              submit(mine);
            }}
            className="num inline-flex items-center gap-1.5 rounded-md border-[1.5px] border-line-strong bg-surface px-2 py-0.5 text-ink-2 hover:border-edge hover:bg-brand hover:text-brand-ink"
          >
            <Wallet className="size-3.5" aria-hidden /> Use my wallet ({short(mine)})
          </button>
        ) : (
          <>
            or
            <button type="button" onClick={() => setVisible(true)} className="font-medium text-ink-2 underline decoration-line-strong underline-offset-2 hover:text-ink">
              connect your wallet
            </button>
          </>
        )}
        {sample && !value && (
          <>
            <span aria-hidden>·</span>
            <button
              type="button"
              onClick={() => {
                setText(sample.address);
                submit(sample.address);
              }}
              className="inline-flex items-center rounded-md border-[1.5px] border-line-strong bg-surface px-2 py-0.5 text-ink-2 hover:border-edge hover:bg-brand hover:text-brand-ink"
            >
              Try {sample.label}&apos;s wallet
            </button>
          </>
        )}
      </div>
    </div>
  );
}
