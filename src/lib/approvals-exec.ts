import { PublicKey, type Connection, type VersionedTransaction } from "@solana/web3.js";
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID, createRevokeInstruction } from "@solana/spl-token";
import type { Approval } from "./approvals";
import { buildTx, confirmSignature, packInstructions } from "./solana";
import { msg, signMany, simulateOk, type RowStatus, type Signer } from "./cleanup-exec";

/** SPL Revoke: clears the delegate and its allowance. Only delegates can be revoked by the owner. */
export function revokeIx(a: Approval, owner: PublicKey) {
  if (a.kind !== "delegate") throw new Error("Only a delegate can be revoked by the owner");
  const programId = a.account.program === "token2022" ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID;
  return createRevokeInstruction(new PublicKey(a.account.pubkey), owner, [], programId);
}

/** Network fee for one transaction of revokes, with headroom: 5,000 lamports a signature plus priority. */
export const REVOKE_FEE_LAMPORTS = 20_000;

/** Revokes the chosen approvals in as few transactions as fit, each simulated before the wallet is asked. */
export async function revokeAll(opts: { connection: Connection; wallet: Signer; approvals: Approval[]; onProgress: (phase: string, s: Record<string, RowStatus>) => void }) {
  const { connection, wallet, onProgress } = opts;
  const owner = wallet.publicKey;
  const statuses: Record<string, RowStatus> = {};
  const emit = (phase: string) => onProgress(phase, { ...statuses });
  const todo = opts.approvals.filter((a) => a.revocable);
  for (const a of todo) statuses[a.id] = { state: "pending" };

  emit("Building transactions…");
  const packed = packInstructions(owner, todo.map((a) => ({ key: a.id, ixs: [revokeIx(a, owner)], cu: 4_000 })));
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  const ready: { keys: string[]; tx: VersionedTransaction }[] = [];
  for (const p of packed) {
    const tx = buildTx(owner, p.ixs, blockhash);
    try {
      await simulateOk(connection, tx);
      ready.push({ keys: p.keys, tx });
    } catch (e) {
      for (const k of p.keys) statuses[k] = { state: "failed", error: msg(e) };
    }
  }
  if (!ready.length) {
    emit("Finished");
    return statuses;
  }
  emit(`Approve ${ready.length} transaction${ready.length > 1 ? "s" : ""} in your wallet…`);
  const signed = await signMany(wallet, ready.map((r) => r.tx)); // a decline throws: nothing was sent
  for (let i = 0; i < signed.length; i++) {
    const { keys } = ready[i];
    for (const k of keys) statuses[k] = { state: "working" };
    emit(`Sending transaction ${i + 1} of ${signed.length}…`);
    try {
      const sig = await connection.sendRawTransaction(signed[i].serialize(), { skipPreflight: true, maxRetries: 3 });
      await confirmSignature(connection, sig, lastValidBlockHeight);
      for (const k of keys) statuses[k] = { state: "done", signature: sig };
    } catch (e) {
      for (const k of keys) statuses[k] = { state: "failed", error: msg(e) };
    }
  }
  emit("Finished");
  return statuses;
}
