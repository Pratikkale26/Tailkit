import { PublicKey, type Connection } from "@solana/web3.js";

export type Authority = { mint: boolean; freeze: boolean }; // true = revoked

/** Mint and freeze authority read straight from the chain, 100 mints per RPC call. Mints that fail to load are left out. */
export async function getAuthorities(connection: Connection, mints: string[]): Promise<Map<string, Authority>> {
  const out = new Map<string, Authority>();
  const unique = [...new Set(mints.filter(Boolean))];
  for (let i = 0; i < unique.length; i += 100) {
    const chunk = unique.slice(i, i + 100);
    const infos = await connection.getMultipleParsedAccounts(chunk.map((m) => new PublicKey(m))).catch(() => null);
    infos?.value.forEach((acc, j) => {
      const info = acc && "parsed" in acc.data ? (acc.data.parsed?.info as { mintAuthority?: string | null; freezeAuthority?: string | null }) : null;
      if (info) out.set(chunk[j], { mint: !info.mintAuthority, freeze: !info.freezeAuthority });
    });
  }
  return out;
}
