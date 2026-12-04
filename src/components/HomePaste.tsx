"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useConnection } from "@solana/wallet-adapter-react";
import { PublicKey, type ParsedAccountData } from "@solana/web3.js";
import { ArrowRight, ClipboardPaste, Loader2 } from "lucide-react";
import { isSolAddress } from "@/lib/cg";
import { cx } from "./ui";

const TOKEN_PROGRAMS = new Set(["TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"]);

type Kind = { href: string; label: string };

/** Works out whether an address is a token mint or a wallet, so one box can route to the right tool. */
async function detect(connection: ReturnType<typeof useConnection>["connection"], addr: string): Promise<Kind[]> {
  const a = encodeURIComponent(addr);
  const token = { href: `/tools/token-check?token=${a}`, label: "Check this token" };
  const wallet = { href: `/tools/wallet-xray?wallet=${a}`, label: "X-Ray this wallet" };
  const info = await connection.getParsedAccountInfo(new PublicKey(addr));
  const v = info.value;
  if (!v) return [wallet]; // Never-funded address: only makes sense as a wallet.
  const owner = v.owner.toBase58();
  if (TOKEN_PROGRAMS.has(owner) && "parsed" in v.data) {
    const p = (v.data as ParsedAccountData).parsed as { type?: string; info?: { owner?: string } };
    if (p.type === "mint") return [token];
    if (p.type === "account" && p.info?.owner) return [{ href: `/tools/wallet-xray?wallet=${encodeURIComponent(p.info.owner)}`, label: "X-Ray the wallet that owns this account" }];
  }
  if (owner === "11111111111111111111111111111111") return [wallet];
  return [token, wallet];
}

export function HomePaste() {
  const router = useRouter();
  const { connection } = useConnection();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [choices, setChoices] = useState<Kind[] | null>(null);

  const run = async (raw: string) => {
    const addr = raw.trim();
    setChoices(null);
    if (!isSolAddress(addr)) {
      setError("That isn't a Solana address. Paste a token mint or a wallet address.");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const kinds = await detect(connection, addr);
      if (kinds.length === 1) router.push(kinds[0].href);
      else setChoices(kinds);
    } catch {
      // Detection is a convenience: if the RPC call fails, let the user pick.
      const a = encodeURIComponent(addr);
      setChoices([
        { href: `/tools/token-check?token=${a}`, label: "Check this token" },
        { href: `/tools/wallet-xray?wallet=${a}`, label: "X-Ray this wallet" },
      ]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4 rounded-2xl border-2 border-edge bg-brand p-5 text-[#111110] shadow-hard-lg sm:p-6">
      <div>
        <p className="headline text-[28px] leading-none uppercase sm:text-[34px]">Paste any address</p>
        <p className="mt-1.5 text-[15px] font-medium">Token or wallet, we&apos;ll work out which and open the right tool.</p>
      </div>
      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          run(value);
        }}
      >
        <input
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setError(null);
            setChoices(null);
          }}
          placeholder="e.g. DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"
          aria-label="Token or wallet address"
          spellCheck={false}
          autoComplete="off"
          className="num h-12 min-w-0 flex-1 rounded-lg border-2 border-[#111110] bg-white px-3 text-sm text-[#111110] outline-none placeholder:text-[#6b6961] focus:shadow-[3px_3px_0_0_#111110]"
        />
        <div className="flex gap-2">
          <button
            type="button"
            onClick={async () => {
              try {
                const t = await navigator.clipboard.readText();
                setValue(t.trim());
                run(t);
              } catch {
                setError("Your browser blocked clipboard access. Paste with Ctrl+V instead.");
              }
            }}
            className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-lg border-2 border-[#111110] bg-white px-4 text-sm font-semibold shadow-[2px_2px_0_0_#111110] transition-transform hover:-translate-y-px active:translate-y-0.5 active:shadow-none sm:flex-none"
          >
            <ClipboardPaste className="size-4" aria-hidden /> Paste
          </button>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-lg border-2 border-[#111110] bg-[#111110] px-5 text-sm font-semibold text-white shadow-[2px_2px_0_0_#111110] transition-transform hover:-translate-y-px active:translate-y-0.5 active:shadow-none disabled:opacity-70 sm:flex-none"
          >
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ArrowRight className="size-4" aria-hidden />} Go
          </button>
        </div>
      </form>
      {error && <p className="text-sm font-semibold">{error}</p>}
      {choices && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium">Couldn&apos;t tell for sure. Open it as:</span>
          {choices.map((c) => (
            <button
              key={c.href}
              onClick={() => router.push(c.href)}
              className={cx("rounded-lg border-2 border-[#111110] bg-white px-3 py-1.5 text-sm font-semibold hover:-translate-y-px")}
            >
              {c.label}
            </button>
          ))}
        </div>
      )}
      <p className="eyebrow flex items-center gap-2">
        <span className="size-1.5 rounded-full bg-[#111110]" aria-hidden /> Read-only. Nothing is signed or sent.
      </p>
    </div>
  );
}
