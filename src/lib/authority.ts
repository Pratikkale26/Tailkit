import { PublicKey, type Connection } from "@solana/web3.js";

export type Authority = { mint: boolean; freeze: boolean }; // true = revoked

/** What a mint account lets its creator do, read from the parsed account (SPL Token and Token-2022). */
export type MintFlags = {
  mintAuthority: string | null;
  freezeAuthority: string | null;
  /** Token-2022: can move or burn tokens from any holder without their signature. */
  permanentDelegate?: string;
  /** Token-2022: fee taken on every transfer, and whether someone can change it. */
  transferFee?: { bps: number; changeable: boolean };
  /** Token-2022: program run on every transfer (null = none yet), and whether someone can set one. */
  transferHook?: { program: string | null; changeable: boolean };
  defaultFrozen?: boolean;
  nonTransferable?: boolean;
  pausable?: { paused: boolean };
};

type Ext = { extension: string; state?: Record<string, unknown> };
type ParsedMint = { mintAuthority?: string | null; freezeAuthority?: string | null; extensions?: Ext[] };

export function parseMint(info: ParsedMint): MintFlags {
  const out: MintFlags = { mintAuthority: info.mintAuthority ?? null, freezeAuthority: info.freezeAuthority ?? null };
  for (const e of info.extensions ?? []) {
    const s = (e.state ?? {}) as Record<string, unknown>;
    switch (e.extension) {
      case "permanentDelegate":
        if (typeof s.delegate === "string") out.permanentDelegate = s.delegate;
        break;
      case "transferFeeConfig": {
        const bps = (f: unknown) => Number((f as { transferFeeBasisPoints?: number } | undefined)?.transferFeeBasisPoints ?? 0);
        // The older fee applies until the newer one's epoch; the higher of the two is what you might pay.
        out.transferFee = { bps: Math.max(bps(s.olderTransferFee), bps(s.newerTransferFee)), changeable: !!s.transferFeeConfigAuthority };
        break;
      }
      case "transferHook":
        out.transferHook = { program: typeof s.programId === "string" ? s.programId : null, changeable: !!s.authority };
        break;
      case "defaultAccountState":
        out.defaultFrozen = s.accountState === "frozen";
        break;
      case "nonTransferable":
        out.nonTransferable = true;
        break;
      case "pausableConfig":
        out.pausable = { paused: !!s.paused };
        break;
    }
  }
  return out;
}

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
