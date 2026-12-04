import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LSTS, decodeStakePool, poolYield } from "@/lib/stake-pool";

// Jito's stake pool account as fetched from mainnet on 4 Dec 2026 (epoch 1104).
const jito = Buffer.from(readFileSync(new URL("./fixtures/jito-stake-pool.b64", import.meta.url), "utf8").trim(), "base64");

describe("decodeStakePool", () => {
  it("reads a real Jito pool account", () => {
    const p = decodeStakePool(jito);
    expect(p.poolMint).toBe("J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn");
    expect(p.lastUpdateEpoch).toBe(BigInt(1104));
    expect(p.epochFee).toBeCloseTo(0.04);
    const y = poolYield(p, 342);
    expect(y.solPerToken).toBeGreaterThan(1.3);
    expect(y.solPerToken).toBeLessThan(1.33);
    expect(y.apy).toBeGreaterThan(0.03);
    expect(y.apy).toBeLessThan(0.08);
  });
  it("rejects data that isn't a stake pool", () => {
    expect(() => decodeStakePool(new Uint8Array(600))).toThrow();
  });
});

describe("poolYield", () => {
  const base = { poolMint: "m", lastUpdateEpoch: BigInt(1), epochFee: 0 };
  it("compounds one epoch's growth over a year", () => {
    const y = poolYield({ ...base, totalLamports: BigInt(1_000_100_000), poolTokenSupply: BigInt(1_000_000_000), lastEpochTotalLamports: BigInt(1_000_000_000), lastEpochPoolTokenSupply: BigInt(1_000_000_000) }, 100);
    expect(y.apy).toBeCloseTo(1.0001 ** 100 - 1, 6);
  });
  it("gives no yield when last epoch is missing or the rate fell", () => {
    expect(poolYield({ ...base, totalLamports: BigInt(2), poolTokenSupply: BigInt(1), lastEpochTotalLamports: BigInt(0), lastEpochPoolTokenSupply: BigInt(0) }, 100).apy).toBeNull();
    expect(poolYield({ ...base, totalLamports: BigInt(9), poolTokenSupply: BigInt(10), lastEpochTotalLamports: BigInt(1), lastEpochPoolTokenSupply: BigInt(1) }, 100).apy).toBeNull();
  });
  it("has unique mints and pools", () => {
    expect(new Set(LSTS.map((l) => l.mint)).size).toBe(LSTS.length);
    expect(new Set(LSTS.map((l) => l.pool)).size).toBe(LSTS.length);
  });
});
