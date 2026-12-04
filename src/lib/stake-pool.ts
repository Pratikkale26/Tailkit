// Reads SPL stake pool accounts (the standard program and Sanctum's forks share the layout).
// Every LST here is backed by a pool that stores both this epoch's and last epoch's
// total SOL and LST supply, so the yield is measured on-chain, not inferred from market prices.

export const STAKE_POOL_PROGRAMS = new Set([
  "SPoo1Ku8WFXoNDMHPsrGSTSG1Y47rzgn41SLUNakuHy",
  "SP12tWFxD9oJsVWNavTTBZvMbA6gkAmxtVgxdqvyvhY",
  "SPMBzsVUuoHA4Jm6KunbsotaahvVikZs1JyTW6iJvbn",
]);

/** Coingecko id, LST mint and its stake pool account. Pools were found with getProgramAccounts (memcmp on pool_mint) and are checked again at read time. */
export const LSTS: { id: string; mint: string; pool: string }[] = [
  { id: "jito-staked-sol", mint: "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn", pool: "Jito4APyf642JPZPx3hGc6WWJ8zPKtRbRs4P815Awbb" },
  { id: "binance-staked-sol", mint: "BNso1VUJnh4zcfpZa6986Ea66P6TCp59hvtNJ8b1X85", pool: "Hr9pzexrBge3vgmBNRR8u42CNQgBXdHm4UkUN2DH4a7r" },
  { id: "jupiter-staked-sol", mint: "jupSoLaHXQiZZTSfEWMTRRgpnyFm8f6sZdosWBjx93v", pool: "8VpRhuxa7sUUepdY3kQiTmX9rS5vx4WgaXiAnXq4KCtr" },
  { id: "drift-staked-sol", mint: "Dso1bDeDjCQxTrWHqUUi63oBvV7Mdm6WaobLbQ7gnPQ", pool: "9mhGNSPArRMHpLDMSmxAvuoizBqtBGqYdT8WGuqgxNdn" },
  { id: "dfdv-staked-sol", mint: "sctmB7GPi5L2Q5G9tUSzXvhZ4YiDMEGcRov9KfArQpx", pool: "pyZMBjpWsVjKANAYK5mpNbKiws2krjRPZ2N2UYCSnbP" },
  { id: "phantom-staked-sol", mint: "pSo1f9nQXWgXibFtKf7NWYxb5enAM4qfP6UJSiXRQfL", pool: "pSPcvR8GmG9aKDUbn9nbKYjkxt9hxMS7kF1qqKJaPqJ" },
  { id: "the-vault-staked-sol", mint: "vSoLxydx6akxyMD9XEcPvGYNGq6Nn66oqVb3UkGkei7", pool: "Fu9BYC6tWBo1KMKaP3CFoKfRhqv9akmy3DuYwnCyWiyC" },
  { id: "jpool", mint: "7Q2afV64in6N6SeZsAAB81TJzwDoD6zpqmHkzi9Dcavn", pool: "CtMyWsrUtAwXWiGr9WjHT5fC3p3fgV8cyGpLTo2LJzG1" },
  { id: "bybit-staked-sol", mint: "Bybit2vBJGhPF52GBdNaQfUJ6ZpThSgHBobjWZpLPb4B", pool: "2aMLkB5p5gVvCwKkdSo5eZAL1WwhZbxezQr1wxiynRhq" },
  { id: "blazestake-staked-sol", mint: "bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1", pool: "stk9ApL5HeVAwPLr3TLhDXdZS8ptVu7zp6ov8HFDuMi" },
  { id: "gate-staked-sol", mint: "gateMurAxe4YFoUR6J63gXGKtkbTfdkMdLjZrCmThFP", pool: "31Mwyr8Qof3LjB7Nn8fuWk6HcGVJCTYFYU3bAmW9fcL1" },
  { id: "mexc-staked-sol", mint: "7cBuurYDdaqxnem7KyMTci6SWhjJKroZ6NUjqH2ewEPB", pool: "CV6bkrUksMwcEC4jfLTJsbHwF3Y2YurZdWWua95Fpbtd" },
  { id: "helius-staked-sol", mint: "he1iusmfkpAdwvxLNGV8Y1iSbj4rUy6yMhEA3fotn9A", pool: "3wK2g8ZdzAH8FJ7PKr2RcvGh7V9VYson5hrVsJM5Lmws" },
  { id: "hylo-staked-sol", mint: "hy1oXYgrBW6PVcJ4s6s2FKavRdwgWTXdfE69AxT7kPT", pool: "hy1oDeVCVRDGkxS26qLVDvRhDpZGfWJ6w9AMvwMegwL" },
  { id: "bonk-staked-sol", mint: "BonK1YhkXEGLZzwtcvRTip3gAL9nCeQD7ppZBLXhtTs", pool: "ArAQfbzsdotoKB5jJcZa3ajQrrPcWr2YQoDAEAiFxJAC" },
  { id: "bitget-staked-sol", mint: "bgSoLfRx1wRPehwC9TyG568AGjnf1sQG1MYa8s3FbfY", pool: "9qrFrE5qoZ3QfYZrZoeXFNRWfErpjzZKudCAoBTvgKjb" },
];

export type StakePool = {
  poolMint: string;
  totalLamports: bigint;
  poolTokenSupply: bigint;
  lastUpdateEpoch: bigint;
  epochFee: number; // share of rewards the manager keeps
  lastEpochTotalLamports: bigint;
  lastEpochPoolTokenSupply: bigint;
};

const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function base58(bytes: Uint8Array) {
  let n = BigInt(0);
  for (const b of bytes) n = n * BigInt(256) + BigInt(b);
  let s = "";
  while (n > BigInt(0)) {
    s = ALPHABET[Number(n % BigInt(58))] + s;
    n /= BigInt(58);
  }
  for (const b of bytes) {
    if (b !== 0) break;
    s = "1" + s;
  }
  return s;
}

/** Borsh decode of the SPL StakePool struct, walking its Option and FutureEpoch fields. */
export function decodeStakePool(data: Uint8Array): StakePool {
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let o = 0;
  const u8 = () => data[o++];
  const u64 = () => {
    const x = v.getBigUint64(o, true);
    o += 8;
    return x;
  };
  const key = () => {
    const k = data.subarray(o, o + 32);
    o += 32;
    return k;
  };
  const fee = () => {
    const denominator = u64();
    const numerator = u64();
    return denominator === BigInt(0) ? 0 : Number(numerator) / Number(denominator);
  };
  const optKey = () => {
    if (u8() === 1) key();
  };
  const futureFee = () => {
    if (u8() !== 0) fee(); // 0 = none, 1 = one epoch, 2 = two epochs
  };

  if (u8() !== 1) throw new Error("Not an initialised stake pool");
  key(); // manager
  key(); // staker
  key(); // stake deposit authority
  u8(); // withdraw bump seed
  key(); // validator list
  key(); // reserve stake
  const poolMint = base58(key());
  key(); // manager fee account
  key(); // token program
  const totalLamports = u64();
  const poolTokenSupply = u64();
  const lastUpdateEpoch = u64();
  o += 8 + 8 + 32; // lockup
  const epochFee = fee();
  futureFee(); // next epoch fee
  optKey(); // preferred deposit validator
  optKey(); // preferred withdraw validator
  fee(); // stake deposit fee
  fee(); // stake withdrawal fee
  futureFee(); // next stake withdrawal fee
  u8(); // stake referral fee
  optKey(); // sol deposit authority
  fee(); // sol deposit fee
  u8(); // sol referral fee
  optKey(); // sol withdraw authority
  fee(); // sol withdrawal fee
  futureFee(); // next sol withdrawal fee
  const lastEpochPoolTokenSupply = u64();
  const lastEpochTotalLamports = u64();
  return { poolMint, totalLamports, poolTokenSupply, lastUpdateEpoch, epochFee, lastEpochTotalLamports, lastEpochPoolTokenSupply };
}

const ratio = (lamports: bigint, supply: bigint) => (supply === BigInt(0) ? 0 : Number((lamports * BigInt(1_000_000_000)) / supply) / 1e9);

/**
 * SOL per LST now and one epoch ago, and the yield that implies, compounded over the epochs in a year.
 * Returns apy null when last epoch's numbers are missing or the pool wasn't updated.
 */
export function poolYield(p: StakePool, epochsPerYear: number) {
  const now = ratio(p.totalLamports, p.poolTokenSupply);
  const before = ratio(p.lastEpochTotalLamports, p.lastEpochPoolTokenSupply);
  const growth = before > 0 ? now / before - 1 : null;
  const apy = growth === null || growth < 0 || growth > 0.01 ? null : (1 + growth) ** epochsPerYear - 1;
  return { solPerToken: now, apy, tvlSol: Number(p.totalLamports) / 1e9 };
}
