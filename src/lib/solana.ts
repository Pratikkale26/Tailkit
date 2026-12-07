import {
  ComputeBudgetProgram,
  PublicKey,
  TransactionMessage,
  VersionedTransaction,
  type Connection,
  type TransactionInstruction,
} from "@solana/web3.js";
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from "@solana/spl-token";

export const LAMPORTS = 1_000_000_000;
export const WSOL_MINT = "So11111111111111111111111111111111111111112";

export type TokenAccount = {
  pubkey: string;
  mint: string;
  program: "spl" | "token2022";
  amountRaw: bigint;
  decimals: number;
  uiAmount: number;
  lamports: number;
  frozen: boolean;
  /** Token-2022 transfer-fee extension: fees withheld in the account block closing. */
  withheldFees: bigint;
  /** Token-2022 accounts whose extensions we don't know how to close safely. */
  blockingExtensions: string[];
  /** Another address allowed to move up to `delegatedRaw` of this account's tokens (SPL Approve). */
  delegate?: string;
  delegatedRaw?: bigint;
  /** Set when someone other than the owner may close the account (and keep its rent). */
  closeAuthority?: string;
};

export type ParsedInfo = {
  mint: string;
  owner?: string;
  state: string;
  delegate?: string;
  delegatedAmount?: { amount: string };
  closeAuthority?: string;
  tokenAmount: { amount: string; decimals: number; uiAmount: number | null };
  extensions?: { extension: string; state?: Record<string, unknown> }[];
};

// Extensions that don't stop a CloseAccount once the balance is zero.
const HARMLESS_EXTENSIONS = new Set(["immutableOwner", "transferFeeAmount", "memoTransfer", "cpiGuard", "nonTransferableAccount", "transferHookAccount", "pausableAccount"]);

/** One jsonParsed SPL Token / Token-2022 account. */
export function parseAccount(pubkey: string, lamports: number, info: ParsedInfo, program: TokenAccount["program"]): TokenAccount {
  let withheld = BigInt(0);
  const blocking: string[] = [];
  for (const ext of info.extensions ?? []) {
    if (ext.extension === "transferFeeAmount") withheld = BigInt(String(ext.state?.withheldAmount ?? 0));
    else if (!HARMLESS_EXTENSIONS.has(ext.extension)) blocking.push(ext.extension);
  }
  return {
    pubkey,
    mint: info.mint,
    program,
    amountRaw: BigInt(info.tokenAmount.amount),
    decimals: info.tokenAmount.decimals,
    uiAmount: info.tokenAmount.uiAmount ?? 0,
    lamports,
    frozen: info.state === "frozen",
    withheldFees: withheld,
    blockingExtensions: blocking,
    ...(info.delegate ? { delegate: info.delegate, delegatedRaw: BigInt(info.delegatedAmount?.amount ?? "0") } : {}),
    ...(info.closeAuthority && info.closeAuthority !== info.owner ? { closeAuthority: info.closeAuthority } : {}),
  };
}

export async function getTokenAccounts(connection: Connection, owner: PublicKey): Promise<TokenAccount[]> {
  const out: TokenAccount[] = [];
  for (const [program, programId] of [
    ["spl", TOKEN_PROGRAM_ID],
    ["token2022", TOKEN_2022_PROGRAM_ID],
  ] as const) {
    const res = await connection.getParsedTokenAccountsByOwner(owner, { programId });
    for (const { pubkey, account } of res.value) {
      const data = account.data as { parsed?: { info?: ParsedInfo } };
      const info = data.parsed?.info;
      if (!info) continue;
      out.push(parseAccount(pubkey.toBase58(), account.lamports, info, program));
    }
  }
  return out;
}

const MAX_TX_BYTES = 1232;

function txSize(payer: PublicKey, ixs: TransactionInstruction[]): number {
  const msg = new TransactionMessage({ payerKey: payer, recentBlockhash: PublicKey.default.toBase58(), instructions: ixs }).compileToV0Message();
  return new VersionedTransaction(msg).serialize().length;
}

/**
 * Packs instruction groups (each group must land in the same transaction, e.g. burn + close)
 * into as few transactions as fit under the size limit. Each transaction gets compute budget
 * instructions sized to its contents.
 */
export function packInstructions<T>(
  payer: PublicKey,
  groups: { key: T; ixs: TransactionInstruction[]; cu: number }[],
  opts: { microLamportsPerCu?: number; maxGroupsPerTx?: number } = {},
): { keys: T[]; ixs: TransactionInstruction[] }[] {
  const price = opts.microLamportsPerCu ?? 50_000;
  const budget = (cu: number) => [ComputeBudgetProgram.setComputeUnitLimit({ units: cu }), ComputeBudgetProgram.setComputeUnitPrice({ microLamports: price })];
  const txs: { keys: T[]; ixs: TransactionInstruction[]; cu: number }[] = [];
  let cur: { keys: T[]; ixs: TransactionInstruction[]; cu: number } = { keys: [], ixs: [], cu: 0 };

  for (const g of groups) {
    const nextIxs = [...cur.ixs, ...g.ixs];
    const nextCu = cur.cu + g.cu;
    const fits = cur.keys.length < (opts.maxGroupsPerTx ?? 40) && txSize(payer, [...budget(nextCu + 5_000), ...nextIxs]) <= MAX_TX_BYTES;
    if (fits) cur = { keys: [...cur.keys, g.key], ixs: nextIxs, cu: nextCu };
    else {
      if (!cur.keys.length) throw new Error("A single action is too large for one transaction");
      txs.push(cur);
      cur = { keys: [g.key], ixs: g.ixs, cu: g.cu };
    }
  }
  if (cur.keys.length) txs.push(cur);
  return txs.map((t) => ({ keys: t.keys, ixs: [...budget(t.cu + 5_000), ...t.ixs] }));
}

export function buildTx(payer: PublicKey, ixs: TransactionInstruction[], blockhash: string) {
  return new VersionedTransaction(new TransactionMessage({ payerKey: payer, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message());
}

/** Estimated network fee in lamports: 5000 per signature + priority fee. */
export function estimateFee(ixs: TransactionInstruction[], microLamportsPerCu = 50_000) {
  let cu = 200_000;
  for (const ix of ixs) {
    if (ix.programId.equals(ComputeBudgetProgram.programId) && ix.data[0] === 2) cu = ix.data.readUInt32LE(1);
  }
  return 5_000 + Math.ceil((cu * microLamportsPerCu) / 1_000_000);
}

/** Polls signature status until confirmed, failed, or the blockhash expires. No websocket needed. */
export async function confirmSignature(connection: Connection, signature: string, lastValidBlockHeight: number, timeoutMs = 90_000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const { value } = await connection.getSignatureStatuses([signature]);
    const s = value[0];
    if (s?.err) throw new Error(`Transaction failed: ${JSON.stringify(s.err)}`);
    if (s && (s.confirmationStatus === "confirmed" || s.confirmationStatus === "finalized")) return;
    const height = await connection.getBlockHeight("confirmed");
    if (height > lastValidBlockHeight) throw new Error("Transaction expired before it was confirmed. Nothing was changed; try again.");
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error("Timed out waiting for confirmation. Check the transaction on Solscan before retrying.");
}

export function explorerTx(sig: string) {
  return `https://solscan.io/tx/${sig}`;
}

export function sol(lamports: number, digits = 4) {
  return `${(lamports / LAMPORTS).toFixed(digits)} SOL`;
}
