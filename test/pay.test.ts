import { describe, expect, it } from "vitest";
import type { ParsedTransactionWithMeta } from "@solana/web3.js";
import { PublicKey } from "@solana/web3.js";
import { fmt, toBaseUnits, tokenAmount, transferUrl, verifyTransfer } from "@/lib/solana-pay";
import { toRaw } from "@/lib/amount";
import { csvCell } from "@/tools/wallet-xray/loss-export";

const ME = "BPWVhp815SKbZZzvpaqr6ssWGDp5bBysKp8xmED3wfhe";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

describe("Solana Pay URL", () => {
  it("follows the transfer-request spec with percent-encoded text", () => {
    const u = transferUrl({ recipient: ME, amount: "5.39", token: "usdc", reference: "4eLn9oqWzvTFVXySeQbkL2YjJsBH7Ho25XRShFSibqKE", label: "Riya's Bakery", message: "Invoice #1042" });
    expect(u).toBe(`solana:${ME}?amount=5.39&spl-token=${USDC}&reference=4eLn9oqWzvTFVXySeQbkL2YjJsBH7Ho25XRShFSibqKE&label=Riya%27s%20Bakery&message=Invoice%20%231042`);
  });
  it("omits spl-token for SOL", () => expect(transferUrl({ recipient: ME, amount: "0.1", token: "sol", reference: ME })).not.toContain("spl-token"));
});

describe("amounts", () => {
  it("rounds the request up so the payer never sends less than asked", () => {
    expect(tokenAmount(500, 92.94, "usdc")).toBe("5.38"); // 5.37981… → 5.38
    expect(tokenAmount(10, 3, "usdc")).toBe("3.34");
    expect(tokenAmount(6, 3, "usdc")).toBe("2.00"); // exact stays exact
    expect(tokenAmount(1, 150, "sol")).toBe("0.006667");
  });
  it("converts decimals to base units without float error", () => {
    expect(toBaseUnits("5.39", 6)).toBe(BigInt(5_390_000));
    expect(toBaseUnits("0.000001", 6)).toBe(BigInt(1));
    expect(toBaseUnits("0.1", 9)).toBe(BigInt(100_000_000));
    expect(fmt(BigInt(10_160_289), 6)).toBe("10.160289");
    expect(fmt(BigInt(5_000_000), 6)).toBe("5");
  });
  it("toRaw parses user input exactly", () => {
    expect(toRaw("1,234.5", 6)).toBe(BigInt(1_234_500_000));
    expect(toRaw("0.1", 9)).toBe(BigInt(100_000_000));
    expect(toRaw(".5", 2)).toBe(BigInt(50));
    expect(toRaw("1.123456789", 6)).toBe(BigInt(1_123_456)); // extra precision dropped, never rounded up
    expect(toRaw("abc", 6)).toBeNull();
    expect(toRaw("", 6)).toBeNull();
    expect(toRaw("-1", 6)).toBeNull();
  });
});

describe("verifyTransfer", () => {
  const tokenTx = (pre: string, post: string, owner = ME, err: unknown = null) =>
    ({
      meta: {
        err,
        preTokenBalances: [{ accountIndex: 1, mint: USDC, owner, uiTokenAmount: { amount: pre } }],
        postTokenBalances: [{ accountIndex: 1, mint: USDC, owner, uiTokenAmount: { amount: post } }],
        preBalances: [],
        postBalances: [],
      },
      transaction: { message: { accountKeys: [] } },
    }) as unknown as ParsedTransactionWithMeta;

  it("accepts a full payment and reports what arrived", () => {
    const v = verifyTransfer(tokenTx("1000000", "6390000"), ME, "usdc", BigInt(5_390_000));
    expect(v).toEqual({ ok: true, received: BigInt(5_390_000) });
  });
  it("accepts overpayment", () => expect(verifyTransfer(tokenTx("0", "6000000"), ME, "usdc", BigInt(5_390_000)).ok).toBe(true));
  it("rejects underpayment with the amounts", () => {
    const v = verifyTransfer(tokenTx("0", "5000000"), ME, "usdc", BigInt(5_390_000));
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.reason).toBe("Underpaid: received 5 of 5.39 USDC.");
  });
  it("rejects a payment to someone else", () => expect(verifyTransfer(tokenTx("0", "9000000", "Other1111111111111111111111111111111111111"), ME, "usdc", BigInt(1)).ok).toBe(false));
  it("rejects a failed transaction", () => expect(verifyTransfer(tokenTx("0", "9000000", ME, { InstructionError: [0, "x"] }), ME, "usdc", BigInt(1)).ok).toBe(false));
  it("checks SOL by the recipient's lamport balance", () => {
    const tx = {
      meta: { err: null, preBalances: [5e9, 1e9], postBalances: [4.89e9, 1.1e9] },
      transaction: { message: { accountKeys: [{ pubkey: new PublicKey("11111111111111111111111111111111") }, { pubkey: new PublicKey(ME) }] } },
    } as unknown as ParsedTransactionWithMeta;
    expect(verifyTransfer(tx, ME, "sol", BigInt(100_000_000))).toEqual({ ok: true, received: BigInt(100_000_000) });
    expect(verifyTransfer(tx, ME, "sol", BigInt(100_000_001)).ok).toBe(false);
  });
});

describe("CSV export guard", () => {
  it("neutralises formula injection in token names", () => {
    expect(csvCell("=HYPERLINK(\"http://x\")")).toBe(`"'=HYPERLINK(""http://x"")"`);
    expect(csvCell("+cmd")).toBe(`"'+cmd"`);
    expect(csvCell("@SUM(A1)")).toBe(`"'@SUM(A1)"`);
    expect(csvCell("-1+HYPERLINK(1)")).toBe(`"'-1+HYPERLINK(1)"`);
  });
  it("keeps numbers and normal names intact", () => {
    expect(csvCell("-186.76")).toBe(`"-186.76"`);
    expect(csvCell(42)).toBe(`"42"`);
    expect(csvCell("BONK")).toBe(`"BONK"`);
  });
});
