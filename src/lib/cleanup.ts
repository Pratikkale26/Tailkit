import { WSOL_MINT, type TokenAccount } from "./solana";

export type Kind = "empty" | "dust" | "unpriced" | "wsol" | "valuable" | "nft" | "blocked";
export type Action = "close" | "burn" | "sell" | "unwrap" | "skip";

export type Pricing = { symbol: string; name: string; image?: string; priceUsd: number | null; valueUsd: number | null; reserveUsd: number | null };

export type Row = TokenAccount & {
  symbol: string;
  name: string;
  image?: string;
  priceUsd: number | null;
  valueUsd: number | null;
  reserveUsd: number | null;
  kind: Kind;
  reason: string;
  canBurn: boolean;
  canSell: boolean;
  defaultAction: Action;
};

/** Never burn anything worth more than this, whatever the user's threshold. */
export const BURN_HARD_CAP_USD = 5;
/** A token with this much liquidity is a real market: sell it, don't burn it. */
export const LIQUID_RESERVE_USD = 10_000;
/** Minimum pool liquidity before we offer a swap. */
export const SELLABLE_RESERVE_USD = 1_000;
/** A sale must return more than this to be worth its transaction fees. */
export const MIN_SALE_LAMPORTS = 20_000;

/** A live Jupiter quote for selling the account's whole balance into SOL. */
export type SaleQuote = { ok: true; lamports: number } | { ok: false; error: string };

export const KIND_LABEL: Record<Kind, string> = {
  empty: "Empty",
  dust: "Dust",
  unpriced: "No price",
  wsol: "Wrapped SOL",
  valuable: "Has value",
  nft: "NFT",
  blocked: "Can't close",
};

export function classify(acct: TokenAccount, p: Pricing | undefined, dustUsd: number, sale?: SaleQuote, solUsd?: number | null): Row {
  const base = {
    ...acct,
    symbol: p?.symbol ?? acct.mint.slice(0, 4) + "…",
    name: p?.name ?? "Unknown token",
    image: p?.image,
    priceUsd: p?.priceUsd ?? null,
    valueUsd: p?.valueUsd ?? null,
    reserveUsd: p?.reserveUsd ?? null,
    canBurn: false,
    canSell: false,
  };
  const empty = acct.amountRaw === BigInt(0);

  if (acct.frozen) return { ...base, kind: "blocked", reason: "Frozen by the token's issuer, so it can't be closed.", defaultAction: "skip" };
  if (acct.blockingExtensions.length)
    return { ...base, kind: "blocked", reason: `Uses token extensions we don't close automatically (${acct.blockingExtensions.join(", ")}).`, defaultAction: "skip" };
  if (acct.withheldFees > BigInt(0)) return { ...base, kind: "blocked", reason: "Holds withheld transfer fees that the issuer must collect first.", defaultAction: "skip" };

  if (acct.mint === WSOL_MINT && !empty)
    return { ...base, symbol: "wSOL", name: "Wrapped SOL", kind: "wsol", reason: "Closing unwraps it: the wrapped SOL and the rent both return to your wallet.", defaultAction: "unwrap" };
  if (empty) return { ...base, kind: "empty", reason: "Zero balance. Closing it returns the rent deposit.", defaultAction: "close" };

  if (acct.decimals === 0 && acct.amountRaw <= BigInt(1) && p?.priceUsd == null)
    return { ...base, kind: "nft", reason: "Looks like an NFT. Left alone: burning NFTs needs a different tool.", defaultAction: "skip" };

  const saleOk = !!sale && sale.ok && sale.lamports >= MIN_SALE_LAMPORTS;
  const saleSol = sale && sale.ok ? sale.lamports / 1e9 : 0;

  if (base.valueUsd == null) {
    // No Coingecko price, but a live quote can still prove it's worth something.
    if (saleOk && solUsd) {
      base.valueUsd = saleSol * solUsd;
    } else if (saleOk) {
      // It has value but we can't put a dollar figure on it: never burn, never act by default.
      return {
        ...base,
        kind: "unpriced",
        canSell: true,
        canBurn: false,
        reason: `No dollar price right now, but it sells for about ${saleSol.toFixed(6)} SOL. Burning is off because it has value.`,
        defaultAction: "skip",
      };
    } else if (sale) {
      // Measured: no route at all, or a sale worth less than its fee.
      return {
        ...base,
        kind: "unpriced",
        canBurn: true,
        reason: sale.ok ? "No price, and a sale would return less than the transaction fee. Burning is the cheaper way to close it." : "No price and no route to sell it: almost certainly worthless.",
        defaultAction: "burn",
      };
    } else {
      // Never checked (too many tokens to quote, or the quote request failed): its value is unknown,
      // so it can't be burned. Only a live quote unlocks burning.
      return { ...base, kind: "unpriced", canBurn: false, reason: "No price, and we couldn't check whether it sells. Left alone; scan again to check it.", defaultAction: "skip" };
    }
  }

  // If a live sale is worth more than Coingecko's figure (stale or thin price), trust the higher one:
  // undervaluing is what could get something worth keeping burned.
  if (saleOk && solUsd) base.valueUsd = Math.max(base.valueUsd, saleSol * solUsd);
  const reserve = base.reserveUsd ?? 0;
  // A measured quote beats reported liquidity, which can be overstated.
  const canSell = sale ? saleOk : reserve >= SELLABLE_RESERVE_USD && base.valueUsd > 0;
  // Same rules as assertSafe, so nothing offered here can be refused at execution.
  // A quote we can't put in dollars (no SOL price) proves value we can't measure: no burning.
  const canBurn = base.valueUsd <= BURN_HARD_CAP_USD && reserve < LIQUID_RESERVE_USD && !(saleOk && !solUsd);

  if (base.valueUsd > dustUsd)
    return { ...base, kind: "valuable", reason: `Worth more than your $${dustUsd} dust limit, so it's protected.`, defaultAction: "skip" };

  return {
    ...base,
    kind: "dust",
    canBurn,
    canSell,
    reason: canSell
      ? `Tiny balance with a live market${saleOk ? `: sells for about ${saleSol.toFixed(6)} SOL right now` : ""}. Selling turns it into SOL and records the loss; then the account is closed.`
      : !canBurn
        ? sale && !sale.ok
          ? "No route to sell it right now, but its pools report real liquidity, so it isn't burned. Left alone."
          : "Worth less than a sale's fee, but it has a real market, so it isn't burned. Left alone."
        : sale && sale.ok
        ? "A sale would return less than the transaction fee, so burning is the cheaper way to close it."
        : sale
          ? "No route to sell it right now. Burning destroys it and closes the account."
          : "Tiny balance with no real market. Burning destroys it and closes the account.",
    defaultAction: canSell ? "sell" : canBurn ? "burn" : "skip",
  };
}

export function allowedActions(r: Row): Action[] {
  switch (r.kind) {
    case "empty":
      return ["close", "skip"];
    case "wsol":
      return ["unwrap", "skip"];
    case "dust":
    case "unpriced":
      return [...(r.canSell ? (["sell"] as const) : []), ...(r.canBurn ? (["burn"] as const) : []), "skip"];
    default:
      return ["skip"];
  }
}

/** Last line of defence, run on every row right before instructions are built. */
export function assertSafe(r: Row, a: Action) {
  if (a === "skip") return;
  if (!allowedActions(r).includes(a)) throw new Error(`Refusing to ${a} ${r.symbol}: not allowed for ${KIND_LABEL[r.kind]} accounts`);
  if (a === "close" && r.amountRaw !== BigInt(0)) throw new Error(`Refusing to close ${r.symbol}: balance is not zero`);
  if (a === "burn") {
    if (r.valueUsd != null && r.valueUsd > BURN_HARD_CAP_USD) throw new Error(`Refusing to burn ${r.symbol}: worth more than $${BURN_HARD_CAP_USD}`);
    if ((r.reserveUsd ?? 0) >= LIQUID_RESERVE_USD) throw new Error(`Refusing to burn ${r.symbol}: it has a real market, sell it instead`);
  }
  if (a === "unwrap" && r.mint !== "So11111111111111111111111111111111111111112") throw new Error("Only wrapped SOL can be unwrapped");
}

/** SOL that comes back to the wallet for this row (rent, plus wrapped SOL when unwrapping). */
export function lamportsBack(r: Row, a: Action) {
  return a === "skip" ? 0 : r.lamports;
}
