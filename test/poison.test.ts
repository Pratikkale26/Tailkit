import { describe, expect, it } from "vitest";
import { NATIVE_SOL, analyze, lookalike, parseTransfers, type Transfer } from "@/lib/poison";

// Made-up addresses following the pattern of a real attack seen on mainnet (same timing and amounts): a minute after a
// wallet traded USDC with a counterparty, a look-alike sent it 0.0001 USDC and 0.000001 SOL.
const ME = "Me11111111111111111111111111111111111111Wa11";
const REAL = "Ab9xRmTq4hVwNc2pLsYk8dFjGz3uEn6bWa5tHy7cQ2Kq";
const FAKE = "Ab9xeK5vJp8NdWq3ZtHm2RcYs7fGb4LuXn9aEk6wPd2Kq";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const T = Date.parse("2026-11-30T22:40:13Z");

const tr = (o: Partial<Transfer>): Transfer => ({ dir: "in", from: "", to: ME, mint: USDC, symbol: "USDC", amount: 1, at: T, tx: "x", ...o });

const history = [
  tr({ dir: "out", from: ME, to: REAL, mint: NATIVE_SOL, symbol: "SOL", amount: 0.03, at: T }),
  tr({ from: REAL, amount: 114.55, at: T + 11_000 }),
  tr({ from: FAKE, amount: 0.0001, at: T + 78_000 }),
  tr({ from: FAKE, mint: NATIVE_SOL, symbol: "SOL", amount: 0.000001, at: T + 84_000 }),
  tr({ dir: "out", from: ME, to: REAL, amount: 225.73, at: T + 86_400_000 }),
];

describe("lookalike", () => {
  it("measures shared ends and ignores unrelated or identical addresses", () => {
    expect(lookalike(FAKE, REAL)).toEqual({ prefix: 4, suffix: 3 });
    expect(lookalike(REAL, REAL)).toBeNull();
    expect(lookalike(REAL, USDC)).toBeNull();
  });
});

describe("analyze", () => {
  it("flags the look-alike, names the address it imitates and how fast it struck", () => {
    const r = analyze(ME, history);
    expect(r.attacks).toHaveLength(1);
    const a = r.attacks[0];
    expect([a.fake, a.real, a.imitatesSelf, a.bait.length, a.lost.length, a.delay]).toEqual([FAKE, REAL, false, 2, 0, 67]);
    expect(r.dust).toHaveLength(2);
  });
  it("reports money sent to the fake address", () => {
    const r = analyze(ME, [...history, tr({ dir: "out", from: ME, to: FAKE, amount: 500, at: T + 90_000_000 })]);
    expect(r.attacks[0].lost.map((t) => t.amount)).toEqual([500]);
  });
  it("catches an address imitating the wallet itself", () => {
    const self = "Me1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaWa11";
    const r = analyze(ME, [tr({ from: self, amount: 0 })]);
    expect(r.attacks.map((a) => [a.fake, a.imitatesSelf])).toEqual([[self, true]]);
  });
  it("flags tokens named like USDC that aren't USDC, and leaves normal history alone", () => {
    const r = analyze(ME, [tr({ from: REAL, symbol: "USDC", mint: "FakeUsdc1111111111111111111111111111111111" }), tr({ from: REAL, amount: 50 })]);
    expect(r.fakeTokens).toHaveLength(1);
    expect(r.attacks).toEqual([]);
  });
});

describe("parseTransfers", () => {
  it("reads Coingecko's wallet transfers", () => {
    const [t] = parseTransfers({
      data: [{ attributes: { direction: "in", from_address: FAKE, to_address: ME, token_address: USDC, symbol: "USDC", amount: "0.0001", block_timestamp: "2026-11-30T22:41:31Z", tx_hash: "h" } }],
    });
    expect(t).toEqual({ dir: "in", from: FAKE, to: ME, mint: USDC, symbol: "USDC", amount: 0.0001, at: Date.parse("2026-11-30T22:41:31Z"), tx: "h" });
  });
});
