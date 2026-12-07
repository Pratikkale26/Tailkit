import { describe, expect, it, vi } from "vitest";
import { Keypair, PublicKey, VersionedTransaction } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { findApprovals, holderOf, summarize } from "@/lib/approvals";
import { revokeAll, revokeIx } from "@/lib/approvals-exec";
import { parseAccount, type ParsedInfo, type TokenAccount } from "@/lib/solana";
import fixture from "./fixtures/approvals-accounts.json";

// Real jsonParsed token accounts, read from mainnet on 7 Dec 2026.
type Raw = { pubkey: string; lamports: number; program: TokenAccount["program"]; info: ParsedInfo };
const load = (wallet: string) => (fixture as Record<string, Raw[]>)[wallet].map((r) => parseAccount(r.pubkey, r.lamports, r.info, r.program));
// A program-controlled vault (off-curve, untouched since March 2025) whose tokens an ordinary wallet may move without limit.
const DORMANT = "3VetwCu2CKZsfFBGmrSu2dehVx7HUJ8g3zdBHFHnm5Wg";
const COLLECTOR = "CxBhuJwhVgNMc7yjnRx3XFAsTnnbYDc2bhAGSaLBjNqZ";
const BOTUSER = "8BxAFN1NQRZ4aup8xcvx2VSsJHZ4pGinB6WTWaR2w59Z";
const WSOL = "So11111111111111111111111111111111111111112";
const JUP = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
const prices: Record<string, number> = { [WSOL]: 140, [JUP]: 0.5 };
const price = (m: string) => prices[m] ?? null;

describe("holderOf", () => {
  it("tells a keypair from a program-derived address", () => {
    expect(holderOf(Keypair.generate().publicKey.toBase58())).toBe("key");
    const [pda] = PublicKey.findProgramAddressSync([Buffer.from("x")], TOKEN_PROGRAM_ID);
    expect(holderOf(pda.toBase58())).toBe("program");
  });
});

describe("parseAccount", () => {
  it("reads the delegate, its allowance and a foreign close authority", () => {
    const a = load(DORMANT).find((x) => x.mint === WSOL)!;
    expect(a.delegate).toBe("EopZ1N3wVNdpiikjpiJPdpJ1evmnh698JdzQCEcRLBo8");
    expect(a.delegatedRaw! > BigInt(2) ** BigInt(63)).toBe(true);
    const usdt = load(BOTUSER).find((x) => x.closeAuthority);
    expect(usdt?.amountRaw).toBe(BigInt(0));
  });
  it("leaves ordinary accounts without approval fields", () => {
    const plain = load(DORMANT).filter((x) => !x.delegate);
    for (const p of plain) expect(p.delegatedRaw).toBeUndefined();
  });
});

describe("findApprovals", () => {
  it("flags unlimited approvals to an ordinary wallet as high risk, priced at the balance", () => {
    const list = findApprovals(load(DORMANT), price);
    const sol = list.find((x) => x.account.mint === WSOL)!;
    expect(sol).toMatchObject({ kind: "delegate", holder: "key", unlimited: true, risk: "high", revocable: true });
    expect(sol.takeable).toBeCloseTo(2.799779914, 6);
    expect(sol.valueUsd).toBeCloseTo(2.799779914 * 140, 3);
    // An approval on an empty account can't take anything today.
    const empty = list.find((x) => x.account.amountRaw === BigInt(0))!;
    expect(empty).toMatchObject({ risk: "low", takeable: 0 });
    expect(list[0].risk).toBe("high");
    expect(list.at(-1)!.risk).toBe("low");
  });

  it("treats a program's approval as medium and a foreign close authority as low", () => {
    const list = findApprovals(load(BOTUSER), price);
    expect(list.find((x) => x.account.mint === JUP)).toMatchObject({ holder: "program", unlimited: true, risk: "medium" });
    // Only the close authority itself can give the power up, so it's information, not a revoke.
    expect(list.find((x) => x.kind === "close")).toMatchObject({ risk: "low", takeable: 0, revocable: false });
  });

  it("treats a foreign close authority on wrapped SOL as high risk: closing pays out the SOL inside", () => {
    const wsol = load(DORMANT).find((x) => x.mint === WSOL)!;
    const stranger = Keypair.generate().publicKey.toBase58();
    const [close] = findApprovals([{ ...wsol, delegate: undefined, delegatedRaw: undefined, closeAuthority: stranger }], price);
    expect(close).toMatchObject({ kind: "close", risk: "high", holder: "key", revocable: false });
    expect(close.valueUsd).toBeCloseTo(2.799779914 * 140, 3);
  });

  it("marks frozen, delegated NFTs (staked or listed) as locked and not revocable here", () => {
    const list = findApprovals(load(COLLECTOR), price);
    expect(list.length).toBe(3);
    for (const a of list) expect(a).toMatchObject({ risk: "locked", revocable: false });
    expect(summarize(list)).toMatchObject({ live: 0, revocable: 0, atRiskUsd: 0 });
  });

  it("summarizes what is at risk", () => {
    const s = summarize(findApprovals(load(DORMANT), price));
    expect(s.high).toBe(3);
    expect(s.ordinaryWallet).toBe(3);
    expect(s.unlimited).toBe(4);
    expect(s.unpriced).toBe(1); // RAY isn't in the test prices
    expect(s.atRiskUsd).toBeCloseTo(2.799779914 * 140 + 401.508863 * 0.5, 2);
  });
});

describe("revoke", () => {
  const owner = Keypair.generate().publicKey;
  it("uses Revoke for a delegate and refuses a close authority", () => {
    const list = findApprovals([...load(DORMANT), ...load(BOTUSER)], price);
    const d = revokeIx(list.find((x) => x.kind === "delegate")!, owner);
    expect(d.data[0]).toBe(5); // TokenInstruction.Revoke
    expect(() => revokeIx(list.find((x) => x.kind === "close")!, owner)).toThrow();
  });

  const connection = {
    simulateTransaction: vi.fn(async () => ({ value: { err: null, logs: [] } })),
    sendRawTransaction: vi.fn(async () => "RevokeSig"),
    getSignatureStatuses: vi.fn(async () => ({ value: [{ confirmationStatus: "confirmed", err: null }] })),
    getBlockHeight: vi.fn(async () => 1),
    getLatestBlockhash: vi.fn(async () => ({ blockhash: "11111111111111111111111111111111", lastValidBlockHeight: 1_000 })),
  };

  it("revokes everything revocable in one signature and skips locked ones", async () => {
    const list = findApprovals([...load(DORMANT), ...load(COLLECTOR), ...load(BOTUSER)], price);
    const sign = vi.fn(async (txs: VersionedTransaction[]) => txs);
    const st = await revokeAll({ connection: connection as never, wallet: { publicKey: owner, signAllTransactions: sign as never }, approvals: list, onProgress: () => {} });
    expect(sign).toHaveBeenCalledTimes(1);
    expect(sign.mock.calls[0][0].length).toBe(1);
    const done = list.filter((a) => a.revocable);
    for (const a of done) expect(st[a.id]).toMatchObject({ state: "done", signature: "RevokeSig" });
    for (const a of list.filter((x) => !x.revocable)) expect(st[a.id]).toBeUndefined();
  });

  it("sends nothing when the wallet declines", async () => {
    connection.sendRawTransaction.mockClear();
    const list = findApprovals(load(DORMANT), price);
    const wallet = { publicKey: owner, signAllTransactions: vi.fn(() => Promise.reject(new Error("User rejected the request."))) as never };
    await expect(revokeAll({ connection: connection as never, wallet, approvals: list, onProgress: () => {} })).rejects.toThrow(/rejected/);
    expect(connection.sendRawTransaction).not.toHaveBeenCalled();
  });
});
