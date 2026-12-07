import { LSTS } from "./stake-pool";

// Tokens whose mint or freeze authority is held on purpose by a known issuer or program.
// For these, an active authority is how the token works (a stablecoin issuer minting on deposit,
// a stake pool minting LST for SOL), not a sign of a rug. Each entry was checked on-chain.
export type KnownIssuer = { issuer: string; kind: "stablecoin" | "lst" | "wrapped" | "pool" };

const CURATED: Record<string, KnownIssuer> = {
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: { issuer: "Circle", kind: "stablecoin" }, // USDC
  HzwqbKZw8HxMN6bF2yFZNrht3c2iXXzpKcFu7uBEDKtr: { issuer: "Circle", kind: "stablecoin" }, // EURC
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: { issuer: "Tether", kind: "stablecoin" }, // USDT
  "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo": { issuer: "Paxos", kind: "stablecoin" }, // PYUSD
  "2u1tszSeqZ3qBWF3uNGPFc8TzMk2tdiwknnRMWGWjGWH": { issuer: "Paxos", kind: "stablecoin" }, // USDG
  USDSwr9ApdHk5bvJKMjzff41FfuX8bSxdKcR81vTwcA: { issuer: "Sky", kind: "stablecoin" }, // USDS
  mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So: { issuer: "Marinade", kind: "lst" }, // mSOL
  "5oVNBeEEQvYi1cX3ir8Dx5n1P7pdxydbGF2X4TxVusJm": { issuer: "Sanctum", kind: "lst" }, // INF
  cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij: { issuer: "Coinbase", kind: "wrapped" }, // cbBTC
  "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh": { issuer: "Wormhole", kind: "wrapped" }, // WBTC (Portal)
  "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs": { issuer: "Wormhole", kind: "wrapped" }, // WETH (Portal)
  "27G8MtK7VtTcCHkpASjSDdkWWYfoqT6ggEuKidVJidD4": { issuer: "Jupiter", kind: "pool" }, // JLP
};

/** Stake-pool LSTs: the mint authority is the pool's withdraw authority, so supply only grows with SOL deposits. */
const KNOWN: Record<string, KnownIssuer> = {
  ...Object.fromEntries(LSTS.map((l) => [l.mint, { issuer: "its stake pool", kind: "lst" as const }])),
  ...CURATED,
};

export function knownIssuer(mint: string | undefined): KnownIssuer | undefined {
  return mint ? KNOWN[mint] : undefined;
}
