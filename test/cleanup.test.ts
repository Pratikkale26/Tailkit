import { describe, expect, it } from "vitest";
import { allowedActions, assertSafe, BURN_HARD_CAP_USD, classify, type Pricing, type SaleQuote } from "@/lib/cleanup";
import type { TokenAccount } from "@/lib/solana";

const WSOL = "So11111111111111111111111111111111111111112";
const acct = (o: Partial<TokenAccount> = {}): TokenAccount => ({
  pubkey: "Acct111111111111111111111111111111111111111",
  mint: "Mint111111111111111111111111111111111111111",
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
const price = (valueUsd: number | null, reserveUsd: number | null = 0): Pricing => ({ symbol: "TKN", name: "Token", priceUsd: valueUsd, valueUsd, reserveUsd });

describe("classify", () => {
  it("closes empty accounts", () => {
    const r = classify(acct({ amountRaw: BigInt(0), uiAmount: 0 }), undefined, 1);
    expect(r.kind).toBe("empty");
    expect(r.defaultAction).toBe("close");
  });
  it("never touches frozen accounts or accounts with withheld fees or unknown extensions", () => {
    expect(classify(acct({ frozen: true }), price(0.01), 1).kind).toBe("blocked");
    expect(classify(acct({ withheldFees: BigInt(5) }), price(0.01), 1).kind).toBe("blocked");
    expect(classify(acct({ blockingExtensions: ["confidentialTransferAccount"] }), price(0.01), 1).kind).toBe("blocked");
  });
  it("protects anything above the dust limit", () => {
    const r = classify(acct(), price(3, 50_000), 1);
    expect(r.kind).toBe("valuable");
    expect(allowedActions(r)).toEqual(["skip"]);
  });
  it("leaves NFTs alone", () => {
    expect(classify(acct({ decimals: 0, amountRaw: BigInt(1) }), undefined, 1).kind).toBe("nft");
  });
  it("unwraps wSOL instead of burning it", () => {
    const r = classify(acct({ mint: WSOL }), undefined, 1);
    expect(r.kind).toBe("wsol");
    expect(allowedActions(r)).toEqual(["unwrap", "skip"]);
  });
  it("never offers to burn an unpriced token whose sale was never checked", () => {
    const r = classify(acct(), undefined, 1);
    expect(r.canBurn).toBe(false);
    expect(r.defaultAction).toBe("skip");
    expect(allowedActions(r)).toEqual(["skip"]);
    expect(() => assertSafe(r, "burn")).toThrow(/Refusing/);
  });
  it("burns an unpriced token only once Jupiter proves it has no route or a fee-sized sale", () => {
    expect(classify(acct(), undefined, 1, { ok: false, error: "No route" }, 150).defaultAction).toBe("burn");
    expect(classify(acct(), undefined, 1, { ok: true, lamports: 1_000 }, 150).defaultAction).toBe("burn");
  });
  it("sells dust that a live quote proves can be sold", () => {
    const r = classify(acct(), price(0.3, 500), 1, { ok: true, lamports: 5_000_000 }, 150);
    expect(r.canSell).toBe(true);
    expect(r.defaultAction).toBe("sell");
  });
  it("burns dust whose sale would return less than the fee", () => {
    const r = classify(acct(), price(0.001, 500), 1, { ok: true, lamports: 1_000 }, 150);
    expect(r.canSell).toBe(false);
    expect(r.defaultAction).toBe("burn");
  });
  it("leaves fee-sized dust alone when its token has a real market (never burns a liquid token)", () => {
    const r = classify(acct(), price(0.001, 500_000), 1, { ok: true, lamports: 1_000 }, 150);
    expect(allowedActions(r)).toEqual(["skip"]);
  });
  it("never burns an unpriced token a quote proves is worth something, even without a SOL price", () => {
    const r = classify(acct(), undefined, 1, { ok: true, lamports: 100_000_000 }, null);
    expect(r.canBurn).toBe(false);
    expect(allowedActions(r)).toEqual(["sell", "skip"]);
    expect(r.defaultAction).toBe("skip");
  });
  it("a quote overrides reported liquidity both ways", () => {
    // Reported reserve is tiny but a real route exists → sellable.
    expect(classify(acct(), price(0.3, 0), 1, { ok: true, lamports: 2_000_000 }, 150).canSell).toBe(true);
    // Reported reserve is huge but no route → not sellable.
    expect(classify(acct(), price(0.3, 5_000_000), 1, { ok: false, error: "no route" }, 150).canSell).toBe(false);
  });
  it("values an unpriced token from its quote and protects it if it's worth real money", () => {
    const r = classify(acct(), undefined, 1, { ok: true, lamports: 100_000_000 }, 150); // 0.1 SOL = $15
    expect(r.kind).toBe("valuable");
    expect(r.valueUsd).toBeCloseTo(15, 6);
  });
  it("calls an unpriced, unsellable token worthless", () => {
    const r = classify(acct(), undefined, 1, { ok: false, error: "no route" }, 150);
    expect(r.kind).toBe("unpriced");
    expect(r.defaultAction).toBe("burn");
  });
});

describe("assertSafe (last line of defence)", () => {
  it("refuses to close a non-empty account", () => {
    const r = { ...classify(acct({ amountRaw: BigInt(0) }), undefined, 1), amountRaw: BigInt(1) };
    expect(() => assertSafe(r, "close")).toThrow(/balance is not zero/);
  });
  it("refuses to burn anything worth more than the hard cap, whatever the dust setting", () => {
    const r = { ...classify(acct(), price(0.5), 1), valueUsd: BURN_HARD_CAP_USD + 1 };
    expect(() => assertSafe(r, "burn")).toThrow(/worth more/);
  });
  it("refuses to burn a token with a real market", () => {
    const r = { ...classify(acct(), price(0.5, 0), 1), reserveUsd: 50_000 };
    expect(() => assertSafe(r, "burn")).toThrow(/real market/);
  });
  it("refuses actions that aren't offered for the row", () => {
    const valuable = classify(acct(), price(3, 50_000), 1);
    for (const a of ["close", "burn", "sell", "unwrap"] as const) expect(() => assertSafe(valuable, a)).toThrow();
    expect(() => assertSafe(valuable, "skip")).not.toThrow();
  });
  it("allows the normal cases", () => {
    expect(() => assertSafe(classify(acct({ amountRaw: BigInt(0) }), undefined, 1), "close")).not.toThrow();
    expect(() => assertSafe(classify(acct(), price(0.01, 100), 1), "burn")).not.toThrow();
  });
});

describe("invariant: what's offered is what's allowed", () => {
  const prices = [undefined, price(0.01, 0), price(0.5, 500), price(0.5, 50_000), price(0.5, 5_000_000), price(3, 50_000), price(20, 0)];
  const sales: (SaleQuote | undefined)[] = [undefined, { ok: true, lamports: 100_000_000 }, { ok: true, lamports: 1_000 }, { ok: false, error: "No routes found" }];
  const accounts = [acct(), acct({ amountRaw: BigInt(0), uiAmount: 0 }), acct({ mint: WSOL }), acct({ decimals: 0, amountRaw: BigInt(1) }), acct({ frozen: true })];
  const cases = accounts.flatMap((a) => prices.flatMap((p) => sales.flatMap((sale) => [150, null].flatMap((sol) => [0.1, 1, 5].map((dust) => ({ a, p, sale, sol, dust }))))));

  it(`holds for all ${cases.length} combinations`, () => {
    for (const { a, p, sale, sol, dust } of cases) {
      const r = classify(a, p, dust, sale, sol);
      const ctx = JSON.stringify({ kind: r.kind, value: r.valueUsd, reserve: r.reserveUsd, sale, sol, dust });
      for (const act of allowedActions(r)) expect(() => assertSafe(r, act), ctx).not.toThrow();
      expect(allowedActions(r), ctx).toContain(r.defaultAction);
      // A quote worth more than the burn cap (0.1 SOL ≈ $15) must never be burnable.
      if (sale?.ok && sale.lamports >= 100_000_000) expect(allowedActions(r), ctx).not.toContain("burn");
    }
  });
});
