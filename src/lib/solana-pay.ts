import { PublicKey, type Connection, type ParsedTransactionWithMeta } from "@solana/web3.js";

export const PAY_TOKENS = {
  usdc: { mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", symbol: "USDC", decimals: 6, shown: 2 },
  usdt: { mint: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", symbol: "USDT", decimals: 6, shown: 2 },
  sol: { mint: null, symbol: "SOL", decimals: 9, shown: 6 },
} as const;
export type PayToken = keyof typeof PAY_TOKENS;

/** Solana Pay transfer request: solana:<recipient>?amount=&spl-token=&reference=&label=&message= */
export function transferUrl(p: { recipient: string; amount: string; token: PayToken; reference: string; label?: string; message?: string }) {
  const t = PAY_TOKENS[p.token];
  const qs = new URLSearchParams();
  qs.set("amount", p.amount);
  if (t.mint) qs.set("spl-token", t.mint);
  qs.set("reference", p.reference);
  if (p.label) qs.set("label", p.label);
  if (p.message) qs.set("message", p.message);
  // URLSearchParams encodes spaces as "+"; Solana Pay expects percent-encoding.
  return `solana:${p.recipient}?${qs.toString().replace(/\+/g, "%20")}`;
}

/** Round up to the token's shown precision so the payer never sends less than asked. */
export function tokenAmount(fiatAmount: number, tokenPriceInFiat: number, token: PayToken): string {
  const t = PAY_TOKENS[token];
  const raw = fiatAmount / tokenPriceInFiat;
  const f = 10 ** t.shown;
  return (Math.ceil(raw * f - 1e-9) / f).toFixed(t.shown);
}

/** Exact decimal string → base units. */
export function toBaseUnits(amount: string, decimals: number): bigint {
  const [i, f = ""] = amount.split(".");
  return BigInt((i || "0") + f.slice(0, decimals).padEnd(decimals, "0"));
}

export type Verification = { ok: true; received: bigint } | { ok: false; reason: string };

/** How much the recipient actually received in this transaction, checked against the request. */
export function verifyTransfer(tx: ParsedTransactionWithMeta, recipient: string, token: PayToken, expected: bigint): Verification {
  if (!tx.meta) return { ok: false, reason: "Transaction details aren't available yet." };
  if (tx.meta.err) return { ok: false, reason: "The payment transaction failed on-chain." };
  const t = PAY_TOKENS[token];
  let received = BigInt(0);
  if (t.mint) {
    const bal = (list: typeof tx.meta.postTokenBalances) =>
      (list ?? []).filter((b) => b.mint === t.mint && b.owner === recipient).reduce((s, b) => s + BigInt(b.uiTokenAmount.amount), BigInt(0));
    received = bal(tx.meta.postTokenBalances) - bal(tx.meta.preTokenBalances);
  } else {
    const idx = tx.transaction.message.accountKeys.findIndex((k) => k.pubkey.toBase58() === recipient);
    if (idx < 0) return { ok: false, reason: "This transaction doesn't pay the recipient." };
    received = BigInt(tx.meta.postBalances[idx] - tx.meta.preBalances[idx]);
  }
  if (received <= BigInt(0)) return { ok: false, reason: `The recipient received no ${t.symbol} in this transaction.` };
  if (received < expected) return { ok: false, reason: `Underpaid: received ${fmt(received, t.decimals)} of ${fmt(expected, t.decimals)} ${t.symbol}.` };
  return { ok: true, received };
}

export function fmt(units: bigint, decimals: number) {
  const s = units.toString().padStart(decimals + 1, "0");
  return `${s.slice(0, -decimals)}.${s.slice(-decimals)}`.replace(/\.?0+$/, "");
}

/** First confirmed transaction that includes the reference key, or null. */
export async function findReference(connection: Connection, reference: string): Promise<string | null> {
  const sigs = await connection.getSignaturesForAddress(new PublicKey(reference), { limit: 5 }, "confirmed");
  const hit = sigs.filter((s) => !s.err).at(-1) ?? sigs.at(-1);
  return hit?.signature ?? null;
}
