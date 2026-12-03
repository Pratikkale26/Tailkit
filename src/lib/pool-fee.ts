import { PublicKey, type Connection } from "@solana/web3.js";

export type PoolFee = {
  /** Fee traders pay, in percent (0.25 = 0.25%). */
  totalPct: number;
  /** The part that goes to liquidity providers, in percent. */
  lpPct: number;
  /** Where the number came from. */
  source: string;
};

const PROGRAMS = {
  whirlpool: "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc",
  raydiumClmm: "CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK",
  raydiumCpmm: "CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C",
  raydiumAmmV4: "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8",
  meteoraDlmm: "LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo",
  pumpswap: "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA",
} as const;

const u16 = (d: Uint8Array, o: number) => d[o] | (d[o + 1] << 8);
const u32 = (d: Uint8Array, o: number) => (d[o] | (d[o + 1] << 8) | (d[o + 2] << 16) | (d[o + 3] << 24)) >>> 0;
const u64 = (d: Uint8Array, o: number) => u32(d, o) + u32(d, o + 4) * 2 ** 32;

/**
 * Reads a pool's real fee tier from its on-chain account (and config account where the fee
 * lives there). Returns null for programs we don't decode, so the caller can fall back.
 */
export async function getPoolFee(connection: Connection, pool: string): Promise<PoolFee | null> {
  const info = await connection.getAccountInfo(new PublicKey(pool));
  if (!info) return null;
  const d = info.data;
  const owner = info.owner.toBase58();

  if (owner === PROGRAMS.whirlpool && d.length >= 49) {
    const fee = u16(d, 45) / 1e4; // hundredths of a basis point → %
    const protocol = u16(d, 47) / 1e4; // basis points of the fee
    return { totalPct: fee, lpPct: fee * (1 - protocol), source: "Orca Whirlpool account" };
  }
  if (owner === PROGRAMS.raydiumClmm && d.length >= 41) {
    const cfg = await connection.getAccountInfo(new PublicKey(d.subarray(9, 41)));
    if (!cfg || cfg.data.length < 57) return null;
    const c = cfg.data;
    const fee = u32(c, 47) / 1e4;
    const cut = (u32(c, 43) + u32(c, 53)) / 1e6;
    return { totalPct: fee, lpPct: fee * (1 - cut), source: "Raydium CLMM config account" };
  }
  if (owner === PROGRAMS.raydiumCpmm && d.length >= 40) {
    const cfg = await connection.getAccountInfo(new PublicKey(d.subarray(8, 40)));
    if (!cfg || cfg.data.length < 36) return null;
    const c = cfg.data;
    const fee = u64(c, 12) / 1e4;
    const cut = (u64(c, 20) + u64(c, 28)) / 1e6;
    return { totalPct: fee, lpPct: fee * (1 - cut), source: "Raydium CPMM config account" };
  }
  if (owner === PROGRAMS.raydiumAmmV4) {
    return { totalPct: 0.25, lpPct: 0.22, source: "Raydium AMM v4 (fixed 0.25%, 0.22% to LPs)" };
  }
  if (owner === PROGRAMS.meteoraDlmm && d.length >= 82) {
    // Base fee only; DLMM adds a variable fee in volatile markets, so this is a floor.
    const fee = (u16(d, 8) * u16(d, 80) * 10 * 10 ** d[34]) / 1e7;
    const protocol = u16(d, 32) / 1e4;
    return { totalPct: fee, lpPct: fee * (1 - protocol), source: "Meteora DLMM account (base fee; volatile periods pay more)" };
  }
  if (owner === PROGRAMS.pumpswap) {
    return { totalPct: 0.25, lpPct: 0.2, source: "PumpSwap (typical 0.25%, 0.20% to LPs)" };
  }
  return null;
}
