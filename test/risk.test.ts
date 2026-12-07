import { describe, expect, it } from "vitest";
import { extensionChecks, runChecks, verdict } from "@/lib/risk";
import { parseMint, type MintFlags } from "@/lib/authority";
import { credibleLiquidity, isSuspiciousPool, mainPool, type Pool, type TokenInfo } from "@/lib/onchain";

const NOW = Date.parse("2026-12-01T00:00:00Z");
const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString();
const pool = (o: Partial<Pool> = {}): Pool => ({
  address: "P",
  name: "TKN / SOL",
  dex: "raydium",
  createdAt: daysAgo(200),
  reserveUsd: 500_000,
  volume24h: 200_000,
  priceUsd: 1,
  baseIsToken: true,
  buys24h: 300,
  sells24h: 250,
  buyers24h: 100,
  sellers24h: 90,
  change24h: 0,
  ...o,
});
const info = (o: Partial<TokenInfo> = {}): TokenInfo => ({
  gtScore: 80,
  gtScoreDetails: {},
  gtVerified: false,
  holderCount: 10_000,
  distribution: { top10: 20, r11_20: 5, r21_40: 5, rest: 70 },
  mintAuthority: "no",
  freezeAuthority: "no",
  honeypot: "unknown",
  developerHoldingPct: 0,
  websites: [],
  categories: [],
  ...o,
});

describe("isSuspiciousPool", () => {
  it("accepts normal pools", () => {
    expect(isSuspiciousPool(pool(), NOW)).toBe(false);
    expect(isSuspiciousPool(pool({ reserveUsd: 900_000, volume24h: 0 }), NOW)).toBe(false); // small pools are never flagged
  });
  it("flags a young $2B pool with almost no trading (the real scam pattern)", () => {
    expect(isSuspiciousPool(pool({ reserveUsd: 2e9, volume24h: 40_000, createdAt: daysAgo(1) }), NOW)).toBe(true);
  });
  it("flags any giant pool whose reserve is >1000× its daily volume", () => {
    expect(isSuspiciousPool(pool({ reserveUsd: 5e9, volume24h: 1_000, createdAt: daysAgo(400) }), NOW)).toBe(true);
  });
  it("credibleLiquidity and mainPool skip overstated pools", () => {
    const fake = pool({ address: "F", reserveUsd: 2e9, volume24h: 10_000, createdAt: daysAgo(1) });
    const real = pool({ address: "R" });
    expect(credibleLiquidity([fake, real])).toBe(500_000);
    expect(mainPool([fake, real])?.address).toBe("R");
  });
});

describe("runChecks + verdict", () => {
  it("a healthy token is low risk", () => {
    const v = verdict(runChecks({ info: info(), pools: [pool()], exit: { sizeUsd: 500, ok: true, receivedUsd: 499, loss: 0.002 }, now: NOW }));
    expect(v.level).toBe("low");
  });
  it("an active mint authority is high risk on its own", () => {
    const v = verdict(runChecks({ info: info({ mintAuthority: "yes" }), pools: [pool()], now: NOW }));
    expect(v.level).toBe("high");
    expect(v.reasons[0].id).toBe("mint");
  });
  it("no sell route is high risk", () => {
    const c = runChecks({ info: info(), pools: [pool()], exit: { sizeUsd: 500, ok: false, error: "No routes found" }, now: NOW });
    expect(c.find((x) => x.id === "exit")?.status).toBe("fail");
    expect(verdict(c).level).toBe("high");
  });
  it("grades the exit by measured loss", () => {
    const at = (loss: number) => runChecks({ exit: { sizeUsd: 500, ok: true, receivedUsd: 500 * (1 - loss), loss }, now: NOW }).find((x) => x.id === "exit")!.status;
    expect(at(0.01)).toBe("pass");
    expect(at(0.05)).toBe("warn");
    expect(at(0.2)).toBe("fail");
  });
  it("doesn't call a quote above the listed price a loss", () => {
    const c = runChecks({ exit: { sizeUsd: 500, ok: true, receivedUsd: 505, loss: -0.01 }, now: NOW }).find((x) => x.id === "exit")!;
    expect(c.status).toBe("pass");
    expect(c.detail).toMatch(/at or above the listed price/);
  });
  it("buys with zero sells is flagged as a likely honeypot", () => {
    const c = runChecks({ pools: [pool({ buys24h: 150, sells24h: 0 })], now: NOW });
    expect(c.find((x) => x.id === "pressure")?.status).toBe("fail");
  });
  it("uses the measured $10k quote instead of reported reserves when pools are overstated", () => {
    const fake = pool({ reserveUsd: 2e9, volume24h: 40_000, createdAt: daysAgo(1) });
    const c = runChecks({ pools: [fake], depth: { sizeUsd: 10_000, ok: true, receivedUsd: 9_770, loss: 0.023 }, now: NOW });
    expect(c.find((x) => x.id === "fake-liquidity")?.status).toBe("warn");
    const liq = c.find((x) => x.id === "liquidity")!;
    expect(liq.label).toBe("Real depth confirmed");
    expect(liq.detail).toMatch(/Measured/);
  });
});

describe("known issuers and Token-2022 extensions", () => {
  const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
  const PYUSD = "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo";
  const JITOSOL = "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn";
  const live = info({ mintAuthority: "yes", freezeAuthority: "yes" });
  // PYUSD's mint account as returned by jsonParsed on mainnet (7 Dec 2026), trimmed.
  const pyusdMint = {
    mintAuthority: "DRXA1H9SjZPyPCEeuAWpfwk8GqVW6dZsKFAtdfpFwApX",
    freezeAuthority: "2apBGMsS6ti9RyF5TwQTDswXBWskiJP2LD4cUEDqYJjk",
    extensions: [
      { extension: "mintCloseAuthority", state: { closeAuthority: "2apBGMsS6ti9RyF5TwQTDswXBWskiJP2LD4cUEDqYJjk" } },
      { extension: "permanentDelegate", state: { delegate: "2apBGMsS6ti9RyF5TwQTDswXBWskiJP2LD4cUEDqYJjk" } },
      { extension: "transferFeeConfig", state: { newerTransferFee: { epoch: 605, maximumFee: 0, transferFeeBasisPoints: 0 }, olderTransferFee: { epoch: 605, maximumFee: 0, transferFeeBasisPoints: 0 }, transferFeeConfigAuthority: "2apBGMsS6ti9RyF5TwQTDswXBWskiJP2LD4cUEDqYJjk" } },
      { extension: "transferHook", state: { authority: "2apBGMsS6ti9RyF5TwQTDswXBWskiJP2LD4cUEDqYJjk", programId: null } },
    ],
  };

  it("doesn't call USDC high risk for having an issuer", () => {
    const checks = runChecks({ info: live, mint: USDC, pools: [pool()], now: NOW });
    expect(checks.find((c) => c.id === "mint")?.status).toBe("info");
    expect(checks.find((c) => c.id === "freeze")?.label).toBe("Circle can freeze accounts");
    expect(checks.some((c) => c.status === "fail")).toBe(false);
    expect(verdict(checks).level).toBe("low");
  });

  it("explains an LST's mint authority as stake-pool deposits", () => {
    const checks = runChecks({ info: info({ mintAuthority: "yes" }), mint: JITOSOL, now: NOW });
    expect(checks.find((c) => c.id === "mint")).toMatchObject({ status: "info", label: "Supply follows SOL deposits" });
  });

  it("still fails an unknown token with live authorities", () => {
    const checks = runChecks({ info: live, mint: "Unknown1111111111111111111111111111111111111", now: NOW });
    expect(checks.filter((c) => c.status === "fail").map((c) => c.id)).toEqual(["mint", "freeze"]);
    expect(verdict(checks).level).toBe("high");
  });

  it("parses Token-2022 extensions from a parsed mint", () => {
    expect(parseMint(pyusdMint)).toEqual({
      mintAuthority: pyusdMint.mintAuthority,
      freezeAuthority: pyusdMint.freezeAuthority,
      permanentDelegate: "2apBGMsS6ti9RyF5TwQTDswXBWskiJP2LD4cUEDqYJjk",
      transferFee: { bps: 0, changeable: true },
      transferHook: { program: null, changeable: true },
    });
    expect(parseMint({ mintAuthority: null, freezeAuthority: null })).toEqual({ mintAuthority: null, freezeAuthority: null });
  });

  it("gives a known issuer's extensions as context, never a verdict", () => {
    const checks = runChecks({ info: { ...live, distribution: { top10: 86, r11_20: 4, r21_40: 3, rest: 7 } }, mint: PYUSD, chain: parseMint(pyusdMint), now: NOW });
    expect(checks.find((c) => c.id === "concentration")?.status).toBe("info");
    const ext = checks.filter((c) => ["delegate", "transfer-fee", "transfer-hook"].includes(c.id));
    expect(ext).toHaveLength(3);
    expect(ext.every((c) => c.status === "info")).toBe(true);
    expect(verdict(checks).level).toBe("low");
  });

  it("flags the same powers on an unknown token", () => {
    const flags = parseMint(pyusdMint);
    const ids = (cs: ReturnType<typeof extensionChecks>, s: string) => cs.filter((c) => c.status === s).map((c) => c.id);
    const cs = extensionChecks(flags, undefined);
    expect(ids(cs, "fail")).toEqual(["delegate"]);
    expect(ids(cs, "warn")).toEqual(["transfer-fee", "transfer-hook"]);
  });

  it("grades transfer fees, hooks, frozen defaults and pauses", () => {
    const base = { mintAuthority: null, freezeAuthority: null };
    const one = (f: Partial<MintFlags>) => extensionChecks({ ...base, ...f }, undefined)[0];
    expect(one({ transferFee: { bps: 500, changeable: false } })).toMatchObject({ status: "warn", label: "Every transfer pays a 5.0% fee" });
    expect(one({ transferFee: { bps: 1500, changeable: false } }).status).toBe("fail");
    expect(extensionChecks({ ...base, transferFee: { bps: 0, changeable: false } }, undefined)).toEqual([]);
    expect(one({ transferHook: { program: "Hook111111111111111111111111111111111111111", changeable: false } }).status).toBe("warn");
    expect(one({ defaultFrozen: true }).status).toBe("fail");
    expect(one({ nonTransferable: true }).status).toBe("fail");
    expect(one({ pausable: { paused: true } }).status).toBe("fail");
    expect(one({ pausable: { paused: false } }).status).toBe("warn");
  });

  it("takes the higher of the old and new transfer fee", () => {
    const f = parseMint({ extensions: [{ extension: "transferFeeConfig", state: { olderTransferFee: { transferFeeBasisPoints: 300 }, newerTransferFee: { transferFeeBasisPoints: 100 } } }] });
    expect(f.transferFee).toEqual({ bps: 300, changeable: false });
  });
});
