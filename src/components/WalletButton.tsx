"use client";

import { useEffect, useRef, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { Check, ChevronDown, Copy, LogOut, Repeat, Wallet } from "lucide-react";
import { Button, cx } from "./ui";
import { short } from "@/lib/cg";

export function WalletButton({ className, size = "sm" }: { className?: string; size?: "sm" | "md" }) {
  const { publicKey, wallet, disconnect, connecting } = useWallet();
  const { setVisible } = useWalletModal();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  if (!publicKey) {
    return (
      <Button size={size} variant="primary" className={className} loading={connecting} onClick={() => setVisible(true)}>
        {!connecting && <Wallet className="size-4" aria-hidden />} Connect wallet
      </Button>
    );
  }

  const addr = publicKey.toBase58();
  return (
    <div ref={ref} className={cx("relative", className)}>
      <Button size={size} onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="menu">
        {/* eslint-disable-next-line @next/next/no-img-element -- wallet icons are data URIs */}
        {wallet?.adapter.icon && <img src={wallet.adapter.icon} alt="" className="size-4" />}
        <span className="num">{short(addr)}</span>
        <ChevronDown className="size-3.5 text-ink-3" aria-hidden />
      </Button>
      {open && (
        <div role="menu" className="absolute right-0 z-50 mt-1 w-48 rounded-lg border-2 border-edge bg-surface shadow-hard p-1 text-sm">
          <MenuItem
            onClick={async () => {
              await navigator.clipboard.writeText(addr);
              setCopied(true);
              setTimeout(() => setCopied(false), 1200);
            }}
          >
            {copied ? <Check className="size-4 text-accent" /> : <Copy className="size-4" />} {copied ? "Copied" : "Copy address"}
          </MenuItem>
          <MenuItem
            onClick={() => {
              setOpen(false);
              setVisible(true);
            }}
          >
            <Repeat className="size-4" /> Change wallet
          </MenuItem>
          <MenuItem
            onClick={() => {
              setOpen(false);
              disconnect();
            }}
          >
            <LogOut className="size-4" /> Disconnect
          </MenuItem>
        </div>
      )}
    </div>
  );
}

function MenuItem({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button role="menuitem" onClick={onClick} className="flex w-full items-center gap-2 rounded px-2.5 py-2 text-left text-ink-2 hover:bg-sunken hover:text-ink">
      {children}
    </button>
  );
}
