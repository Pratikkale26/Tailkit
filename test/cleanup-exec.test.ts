import { describe, expect, it, vi } from "vitest";
import { Keypair, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { classify } from "@/lib/cleanup";
import type { TokenAccount } from "@/lib/solana";

// Jupiter is mocked: a sale builds a dummy transaction that simulates fine.
vi.mock("@/lib/jupiter", () => ({
  getQuote: vi.fn(async () => ({ outAmount: "5000000" })),
  getSwapTx: vi.fn(async () => ({ tx: dummyTx(), lastValidBlockHeight: 1_000 })),
}));
const { executePlan } = await import("@/lib/cleanup-exec");

const owner = Keypair.generate().publicKey;
function dummyTx() {
  return new VersionedTransaction(new TransactionMessage({ payerKey: owner, recentBlockhash: "11111111111111111111111111111111", instructions: [] }).compileToV0Message());
}
const acct = (pubkey: string, o: Partial<TokenAccount> = {}): TokenAccount => ({
  pubkey,
  mint: Keypair.generate().publicKey.toBase58(),
  program: "spl",
  amountRaw: BigInt(1_000_000),
  decimals: 6,
  uiAmount: 1,
  lamports: 2_039_280,
  frozen: false,
  withheldFees: BigInt(0),
  blockingExtensions: [],
  ...o,
});
const connection = {
  simulateTransaction: vi.fn(async () => ({ value: { err: null, logs: [] } })),
  sendRawTransaction: vi.fn(async () => "SaleSig"),
  getSignatureStatuses: vi.fn(async () => ({ value: [{ confirmationStatus: "confirmed", err: null }] })),
  getBlockHeight: vi.fn(async () => 1),
  getLatestBlockhash: vi.fn(async () => ({ blockhash: "11111111111111111111111111111111", lastValidBlockHeight: 1_000 })),
};

const sellRow = classify(acct(Keypair.generate().publicKey.toBase58()), { symbol: "DUST", name: "Dust", priceUsd: 0.3, valueUsd: 0.3, reserveUsd: 500 }, 1, { ok: true, lamports: 5_000_000 }, 150);
const emptyRow = classify(acct(Keypair.generate().publicKey.toBase58(), { amountRaw: BigInt(0), uiAmount: 0 }), undefined, 1);
const plan = [
  { row: sellRow, action: "sell" as const },
  { row: emptyRow, action: "close" as const },
];
const declined = () => Promise.reject(new Error("User rejected the request."));

describe("executePlan when the wallet declines", () => {
  it("keeps the receipt when sales went out and the closes were declined", async () => {
    let call = 0;
    const wallet = { publicKey: owner, signAllTransactions: vi.fn(async (txs: VersionedTransaction[]) => (call++ === 0 ? txs : declined())) as never };
    const statuses = await executePlan({ connection: connection as never, wallet, plan, slippageBps: 100, onProgress: () => {} });
    expect(statuses[sellRow.pubkey]).toMatchObject({ state: "done", signature: "SaleSig", soldForLamports: 5_000_000 });
    expect(statuses[emptyRow.pubkey]).toMatchObject({ state: "failed", error: "You declined in your wallet." });
  });

  it("reports nothing sent when the first approval is declined", async () => {
    const wallet = { publicKey: owner, signAllTransactions: vi.fn(declined) as never };
    await expect(executePlan({ connection: connection as never, wallet, plan, slippageBps: 100, onProgress: () => {} })).rejects.toThrow(/rejected/);
  });

  it("reports nothing sent when only closes were planned and they were declined", async () => {
    const wallet = { publicKey: owner, signAllTransactions: vi.fn(declined) as never };
    await expect(executePlan({ connection: connection as never, wallet, plan: [plan[1]], slippageBps: 100, onProgress: () => {} })).rejects.toThrow(/rejected/);
  });
});


describe("executePlan when a close fails after a sale", () => {
  it("still counts the sale, without the rent", async () => {
    let sends = 0;
    const conn = { ...connection, sendRawTransaction: vi.fn(async () => (sends++ === 0 ? "SaleSig" : Promise.reject(new Error("blockhash not found")))) };
    const wallet = { publicKey: owner, signAllTransactions: vi.fn(async (txs: VersionedTransaction[]) => txs) as never };
    const statuses = await executePlan({ connection: conn as never, wallet, plan, slippageBps: 100, onProgress: () => {} });
    expect(statuses[sellRow.pubkey]).toMatchObject({ state: "done", signature: "SaleSig", soldForLamports: 5_000_000 });
    expect(statuses[sellRow.pubkey].closed).toBeUndefined();
    expect(statuses[emptyRow.pubkey].state).toBe("failed");
  });
});
