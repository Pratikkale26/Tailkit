// Address poisoning: a scammer makes an address with the same first and last characters as one
// you really use, then sends you a tiny transfer from it so it sits in your history. If you later
// copy "the address you used last time" from there, your money goes to the scammer.

export type Transfer = {
  dir: "in" | "out";
  from: string;
  to: string;
  mint: string;
  symbol: string;
  amount: number;
  at: number;
  tx: string;
};

type TransfersResponse = { data: { attributes: Record<string, unknown> }[]; meta?: { next_cursor?: string | null } };

export function parseTransfers(r: TransfersResponse): Transfer[] {
  return r.data.map(({ attributes: a }) => ({
    dir: a.direction === "out" ? "out" : "in",
    from: String(a.from_address ?? ""),
    to: String(a.to_address ?? ""),
    mint: String(a.token_address ?? ""),
    symbol: String(a.symbol ?? ""),
    amount: Number(a.amount) || 0,
    at: Date.parse(String(a.block_timestamp)),
    tx: String(a.tx_hash ?? ""),
  }));
}

/** How many leading and trailing characters two different addresses share, if enough to fool a glance. */
export function lookalike(a: string, b: string): { prefix: number; suffix: number } | null {
  if (a === b) return null;
  let prefix = 0;
  while (prefix < a.length && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (suffix < a.length - prefix && a[a.length - 1 - suffix] === b[b.length - 1 - suffix]) suffix++;
  // Three or more at both ends is about a 1-in-38-billion coincidence between two random addresses.
  return prefix >= 3 && suffix >= 3 ? { prefix, suffix } : null;
}

export const NATIVE_SOL = "11111111111111111111111111111111";
const REAL_MINTS: Record<string, string[]> = {
  USDC: ["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"],
  USDT: ["Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"],
  SOL: [NATIVE_SOL, "So11111111111111111111111111111111111111112"],
  WSOL: ["So11111111111111111111111111111111111111112"],
  JUP: ["JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN"],
  PYUSD: ["2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo"],
};

/** Below these amounts a transfer is worth nothing, so its only purpose is to be seen. */
export function isDust(t: Transfer) {
  if (t.mint === NATIVE_SOL || REAL_MINTS.SOL.includes(t.mint)) return t.amount < 0.0001;
  if (REAL_MINTS.USDC.includes(t.mint) || REAL_MINTS.USDT.includes(t.mint) || REAL_MINTS.PYUSD.includes(t.mint)) return t.amount < 0.01;
  return t.amount === 0;
}

export type Attack = {
  fake: string;
  /** The address it imitates: one you've used, or your own. */
  real: string;
  imitatesSelf: boolean;
  match: { prefix: number; suffix: number };
  /** What the fake address sent you. */
  bait: Transfer[];
  /** Money you sent to the fake address. */
  lost: Transfer[];
  /** Seconds between your last real transfer with the imitated address and the first bait. */
  delay: number | null;
};

export type PoisonReport = {
  attacks: Attack[];
  fakeTokens: Transfer[];
  dust: Transfer[];
  transfers: number;
  from: number | null;
  to: number | null;
};

export function analyze(wallet: string, transfers: Transfer[]): PoisonReport {
  type Party = { addr: string; first: number; sent: Transfer[]; received: Transfer[] };
  const parties = new Map<string, Party>();
  for (const t of [...transfers].sort((a, b) => a.at - b.at)) {
    const addr = t.dir === "out" ? t.to : t.from;
    if (!addr || addr === wallet) continue;
    const p = parties.get(addr) ?? { addr, first: t.at, sent: [], received: [] };
    (t.dir === "out" ? p.sent : p.received).push(t);
    parties.set(addr, p);
  }

  const list = [...parties.values()];
  const attacks: Attack[] = [];
  const claimed = new Set<string>();
  // Pairs of counterparties that look alike: the one you dealt with first is the real one.
  // A fake that imitates your own address is checked against the wallet itself.
  for (const fake of list) {
    const self = lookalike(fake.addr, wallet);
    let real: Party | null = null;
    let match = self;
    if (!self) {
      for (const other of list) {
        const m = lookalike(fake.addr, other.addr);
        if (!m || other.first > fake.first) continue;
        // The real one is the one with genuine traffic; a fake only ever sends dust.
        const genuine = (p: Party) => p.sent.length > 0 || p.received.some((t) => !isDust(t));
        if (genuine(fake) && !genuine(other)) continue;
        real = other;
        match = m;
        break;
      }
      if (!real) continue;
    }
    if (claimed.has(fake.addr)) continue;
    claimed.add(fake.addr);
    const bait = fake.received;
    const firstBait = bait[0]?.at;
    const lastReal = real ? [...real.sent, ...real.received].filter((t) => firstBait == null || t.at <= firstBait).at(-1)?.at : undefined;
    attacks.push({
      fake: fake.addr,
      real: real ? real.addr : wallet,
      imitatesSelf: !real,
      match: match!,
      bait,
      lost: fake.sent,
      delay: firstBait != null && lastReal != null ? Math.round((firstBait - lastReal) / 1000) : null,
    });
  }
  attacks.sort((a, b) => b.lost.length - a.lost.length || (b.bait[0]?.at ?? 0) - (a.bait[0]?.at ?? 0));

  const incoming = transfers.filter((t) => t.dir === "in");
  const fakeTokens = incoming.filter((t) => {
    const sym = t.symbol.toUpperCase().replace(/[^A-Z]/g, "");
    return REAL_MINTS[sym] && !REAL_MINTS[sym].includes(t.mint);
  });
  const times = transfers.map((t) => t.at).filter(Number.isFinite);
  return {
    attacks,
    fakeTokens,
    dust: incoming.filter(isDust),
    transfers: transfers.length,
    from: times.length ? Math.min(...times) : null,
    to: times.length ? Math.max(...times) : null,
  };
}
