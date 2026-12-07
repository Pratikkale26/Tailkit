// Token Approvals: who else can move tokens out of a wallet.
//
// An SPL token account can name one delegate (set by an "Approve" the owner signed) that may
// transfer or burn up to `delegatedAmount` of its tokens without asking again. Trading bots,
// limit orders, staking and NFT listings use this; so do wallet drainers. It stays in place
// until the owner revokes it or the account is closed. Separately, an account's close authority
// may be handed to someone else, who can then close it once empty and keep its rent; only that
// authority can give it back (SPL SetAuthority checks the current close authority, not the owner).
// For wrapped SOL it's worse: a native account can be closed with SOL still in it, and whoever
// closes it receives everything.

import { PublicKey } from "@solana/web3.js";
import { NATIVE_MINT, NATIVE_MINT_2022 } from "@solana/spl-token";
import type { TokenAccount } from "./solana";

/** u64::MAX is what apps ask for when they want "everything, forever". Spending lowers it, so anything above 2^63 is effectively unlimited. */
const UNLIMITED = BigInt(2) ** BigInt(63);
/** Wrapped SOL (SPL Token and Token-2022 native mints): closing the account pays out its whole balance. */
const NATIVE_MINTS = new Set([NATIVE_MINT.toBase58(), NATIVE_MINT_2022.toBase58()]);

export type Holder = "key" | "program";
export type Risk = "high" | "medium" | "low" | "locked";

export type Approval = {
  id: string;
  kind: "delegate" | "close";
  account: TokenAccount;
  /** The address that was given the power. */
  to: string;
  /** "key": an ordinary keypair, so whoever holds its private key can act any time. "program": an address only a program can sign for. */
  holder: Holder;
  unlimited: boolean;
  /** Tokens the delegate may still move, in whole units (capped for display when unlimited). */
  allowance: number;
  /** What it could take right now: the smaller of the allowance and the balance. */
  takeable: number;
  valueUsd: number | null;
  risk: Risk;
  /** The owner can take it back from here: delegates on unfrozen accounts only. */
  revocable: boolean;
};

/** Ed25519 point check: a keypair's public key is on the curve, a program-derived address never is. */
export function holderOf(address: string): Holder {
  try {
    return PublicKey.isOnCurve(new PublicKey(address).toBytes()) ? "key" : "program";
  } catch {
    return "key";
  }
}

const RANK: Record<Risk, number> = { high: 0, medium: 1, low: 2, locked: 3 };

export function findApprovals(accounts: TokenAccount[], priceUsd: (mint: string) => number | null | undefined): Approval[] {
  const out: Approval[] = [];
  for (const a of accounts) {
    const scale = 10 ** a.decimals;
    const price = priceUsd(a.mint) ?? null;
    if (a.delegate && a.delegatedRaw != null && a.delegatedRaw > BigInt(0)) {
      const unlimited = a.delegatedRaw >= UNLIMITED;
      const takeRaw = a.delegatedRaw < a.amountRaw ? a.delegatedRaw : a.amountRaw;
      const takeable = Number(takeRaw) / scale;
      const holder = holderOf(a.delegate);
      const risk: Risk = a.frozen ? "locked" : takeRaw === BigInt(0) ? "low" : holder === "key" ? "high" : "medium";
      out.push({
        id: `${a.pubkey}:delegate`,
        kind: "delegate",
        account: a,
        to: a.delegate,
        holder,
        unlimited,
        allowance: Number(a.delegatedRaw) / scale,
        takeable,
        valueUsd: price == null ? null : takeable * price,
        risk,
        revocable: !a.frozen,
      });
    }
    if (a.closeAuthority) {
      const native = NATIVE_MINTS.has(a.mint) && a.amountRaw > BigInt(0);
      const takeable = native ? a.uiAmount : 0;
      out.push({
        id: `${a.pubkey}:close`,
        kind: "close",
        account: a,
        to: a.closeAuthority,
        holder: holderOf(a.closeAuthority),
        unlimited: false,
        allowance: takeable,
        takeable,
        valueUsd: native && price != null ? takeable * price : null,
        risk: a.frozen ? "locked" : native ? "high" : "low",
        revocable: false,
      });
    }
  }
  return out.sort((x, y) => RANK[x.risk] - RANK[y.risk] || (y.valueUsd ?? -1) - (x.valueUsd ?? -1) || y.takeable - x.takeable);
}

export function summarize(approvals: Approval[]) {
  const live = approvals.filter((a) => a.risk === "high" || a.risk === "medium");
  const priced = live.filter((a) => a.valueUsd != null);
  return {
    total: approvals.length,
    live: live.length,
    high: approvals.filter((a) => a.risk === "high").length,
    /** Live approvals held by an ordinary keypair: whoever has its key can act at any time. */
    ordinaryWallet: live.filter((a) => a.holder === "key").length,
    unlimited: approvals.filter((a) => a.kind === "delegate" && a.unlimited && a.risk !== "locked").length,
    atRiskUsd: priced.reduce((s, a) => s + (a.valueUsd ?? 0), 0),
    unpriced: live.length - priced.length,
    revocable: approvals.filter((a) => a.revocable).length,
  };
}
