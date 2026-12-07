import { PublicKey, type Connection, type VersionedTransaction } from "@solana/web3.js";
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID, createBurnCheckedInstruction, createCloseAccountInstruction } from "@solana/spl-token";
import { assertSafe, type Action, type Row } from "./cleanup";
import { buildTx, confirmSignature, packInstructions } from "./solana";
import { getQuote, getSwapTx } from "./jupiter";

export type RowStatus = { state: "pending" | "working" | "done" | "failed" | "skipped"; signature?: string; error?: string; soldForLamports?: number; closed?: boolean };
export type Progress = { phase: string; statuses: Record<string, RowStatus> };

export type Signer = {
  publicKey: PublicKey;
  signAllTransactions?: <T extends VersionedTransaction>(txs: T[]) => Promise<T[]>;
  signTransaction?: <T extends VersionedTransaction>(tx: T) => Promise<T>;
};

export async function signMany(w: Signer, txs: VersionedTransaction[]) {
  if (w.signAllTransactions) return w.signAllTransactions(txs);
  if (!w.signTransaction) throw new Error("This wallet can't sign transactions");
  const out: VersionedTransaction[] = [];
  for (const t of txs) out.push(await w.signTransaction(t));
  return out;
}

export async function simulateOk(connection: Connection, tx: VersionedTransaction) {
  const sim = await connection.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true });
  if (sim.value.err) {
    const log = sim.value.logs?.slice(-3).join(" ") ?? "";
    throw new Error(`Simulation failed: ${JSON.stringify(sim.value.err)} ${log}`.trim());
  }
}

/**
 * Runs a cleanup plan in two phases:
 *  1. Sells (one Jupiter transaction per token), signed together.
 *  2. Closes / burns / unwraps, packed into as few transactions as possible, signed together.
 * Every transaction is simulated before the wallet is asked to sign. Failures are per row.
 */
export async function executePlan(opts: {
  connection: Connection;
  wallet: Signer;
  plan: { row: Row; action: Action }[];
  slippageBps: number;
  onProgress: (p: Progress) => void;
}) {
  const { connection, wallet, plan, onProgress } = opts;
  const owner = wallet.publicKey;
  const statuses: Record<string, RowStatus> = {};
  const emit = (phase: string) => onProgress({ phase, statuses: { ...statuses } });
  for (const { row, action } of plan) {
    assertSafe(row, action);
    statuses[row.pubkey] = { state: action === "skip" ? "skipped" : "pending" };
  }

  // Phase 1: sells
  const sells = plan.filter((p) => p.action === "sell");
  const soldOk = new Set<string>();
  if (sells.length) {
    emit("Getting swap routes from Jupiter…");
    const built: { row: Row; tx: VersionedTransaction; lvbh: number; out: number }[] = [];
    for (const { row } of sells) {
      statuses[row.pubkey] = { state: "working" };
      emit(`Preparing sale of ${row.symbol}…`);
      try {
        const q = await getQuote(row.mint, row.amountRaw, { slippageBps: opts.slippageBps });
        const { tx, lastValidBlockHeight } = await getSwapTx(q, owner.toBase58());
        await simulateOk(connection, tx);
        built.push({ row, tx, lvbh: lastValidBlockHeight, out: Number(q.outAmount) });
      } catch (e) {
        statuses[row.pubkey] = { state: "failed", error: `Couldn't sell: ${msg(e)}` };
      }
    }
    if (built.length) {
      emit(`Approve ${built.length} sale${built.length > 1 ? "s" : ""} in your wallet…`);
      const signed = await signMany(wallet, built.map((b) => b.tx));
      for (let i = 0; i < signed.length; i++) {
        const b = built[i];
        emit(`Selling ${b.row.symbol}…`);
        try {
          const sig = await connection.sendRawTransaction(signed[i].serialize(), { skipPreflight: true, maxRetries: 3 });
          statuses[b.row.pubkey] = { state: "working", signature: sig };
          await confirmSignature(connection, sig, b.lvbh);
          soldOk.add(b.row.pubkey);
          statuses[b.row.pubkey] = { state: "working", signature: sig, soldForLamports: b.out };
        } catch (e) {
          statuses[b.row.pubkey] = { ...statuses[b.row.pubkey], state: "failed", error: msg(e) };
        }
      }
    }
  }

  // Phase 2: closes, burns, unwraps (+ closing accounts emptied by a sale)
  type G = { key: string; ixs: ReturnType<typeof createCloseAccountInstruction>[]; cu: number };
  const groups: G[] = [];
  for (const { row, action } of plan) {
    const programId = row.program === "token2022" ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID;
    const acct = new PublicKey(row.pubkey);
    const close = createCloseAccountInstruction(acct, owner, owner, [], programId);
    if (action === "close" || action === "unwrap") groups.push({ key: row.pubkey, ixs: [close], cu: 4_000 });
    else if (action === "burn")
      groups.push({ key: row.pubkey, ixs: [createBurnCheckedInstruction(acct, new PublicKey(row.mint), owner, row.amountRaw, row.decimals, [], programId), close], cu: 9_000 });
    else if (action === "sell" && soldOk.has(row.pubkey)) groups.push({ key: row.pubkey, ixs: [close], cu: 4_000 });
  }

  if (groups.length) {
    emit("Building transactions…");
    const packed = packInstructions(owner, groups);
    const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
    const ready: { keys: string[]; tx: VersionedTransaction }[] = [];
    for (const p of packed) {
      const tx = buildTx(owner, p.ixs, blockhash);
      try {
        await simulateOk(connection, tx);
        ready.push({ keys: p.keys, tx });
      } catch (e) {
        for (const k of p.keys) statuses[k] = { ...statuses[k], state: "failed", error: msg(e) };
      }
    }
    if (ready.length) {
      emit(`Approve ${ready.length} transaction${ready.length > 1 ? "s" : ""} in your wallet…`);
      let signed: VersionedTransaction[] = [];
      try {
        signed = await signMany(wallet, ready.map((r) => r.tx));
      } catch (e) {
        // Nothing sent yet: let the caller report "nothing was sent". After a sale went out,
        // the receipt must still show it, so mark these rows as declined and carry on.
        if (!soldOk.size && !Object.values(statuses).some((s) => s.signature)) throw e;
        for (const r of ready) for (const k of r.keys) statuses[k] = { ...statuses[k], state: "failed", error: msg(e) };
      }
      for (let i = 0; i < signed.length; i++) {
        const { keys } = ready[i];
        emit(`Sending transaction ${i + 1} of ${signed.length}…`);
        for (const k of keys) statuses[k] = { ...statuses[k], state: "working" };
        try {
          const sig = await connection.sendRawTransaction(signed[i].serialize(), { skipPreflight: true, maxRetries: 3 });
          await confirmSignature(connection, sig, lastValidBlockHeight);
          for (const k of keys) statuses[k] = { ...statuses[k], state: "done", signature: sig, closed: true };
        } catch (e) {
          for (const k of keys) statuses[k] = { ...statuses[k], state: "failed", error: msg(e) };
        }
        emit(`Sent ${i + 1} of ${signed.length}`);
      }
    }
  }

  // A sold token counts as sold even if closing its account afterwards failed or was declined;
  // `closed` stays unset, so the receipt counts the sale but not the rent.
  for (const k of soldOk) if (statuses[k].state !== "done") statuses[k] = { ...statuses[k], state: "done", error: undefined };
  emit("Finished");
  return statuses;
}

export function msg(e: unknown) {
  const m = e instanceof Error ? e.message : String(e);
  if (/User rejected|rejected the request/i.test(m)) return "You declined in your wallet.";
  if (/InvalidAccountForFee|insufficient (funds|lamports) for fee|^Simulation failed: "AccountNotFound"/i.test(m)) return "This wallet has no SOL to pay the network fee. Send it a little SOL (0.001 is plenty) and try again.";
  return m.length > 200 ? `${m.slice(0, 200)}…` : m;
}
