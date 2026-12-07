import { credibleLiquidity, isSuspiciousPool, type HolderPoint, type Pool, type TokenInfo, type TokenSummary } from "./onchain";
import type { MintFlags } from "./authority";
import { knownIssuer, type KnownIssuer } from "./known-tokens";

/** "info" is a fact worth knowing that doesn't count toward the verdict. */
export type CheckStatus = "pass" | "warn" | "fail" | "info" | "unknown";
export type Check = { id: string; label: string; status: CheckStatus; detail: string; weight: number };
export type Verdict = { level: "low" | "medium" | "high" | "unknown"; reasons: Check[]; checks: Check[] };

const plural = (n: number, unit: string) => `${n.toLocaleString()} ${unit}${n === 1 ? "" : "s"}`;
const fmtPct = (n: number) => `${n.toFixed(n < 10 ? 1 : 0)}%`;
const fmtUsd = (n: number) => (n >= 1e9 ? `$${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}k` : `$${n.toFixed(0)}`);

export type ExitTest = { sizeUsd: number; ok: true; receivedUsd: number; loss: number } | { sizeUsd: number; ok: false; error: string };

export function runChecks(input: {
  token?: TokenSummary;
  info?: TokenInfo;
  /** The token's mint address, used to recognise tokens with a known issuer. Defaults to token.address. */
  mint?: string;
  /** Mint account read from the chain, including Token-2022 extensions. */
  chain?: MintFlags;
  pools?: Pool[];
  holders?: HolderPoint[];
  /** Live sell quote for a small amount ($500): can you get out at all? */
  exit?: ExitTest;
  /** Live sell quote for a larger amount ($10k): how deep is the market really? */
  depth?: ExitTest;
  now?: number;
}): Check[] {
  const { token, info, pools, holders, exit, depth, chain } = input;
  const now = input.now ?? Date.now();
  const checks: Check[] = [];
  const known = knownIssuer(input.mint ?? token?.address);
  const sym = token?.symbol ?? "this token";

  // 1. Mint authority
  if (info) {
    checks.push(
      info.mintAuthority === "no"
        ? { id: "mint", label: "Supply is fixed", status: "pass", detail: "Mint authority is revoked, so nobody can create more tokens.", weight: 3 }
        : info.mintAuthority === "yes"
          ? known
            ? { id: "mint", label: knownMintLabel(known), status: "info", detail: knownMintDetail(known, sym), weight: 3 }
            : { id: "mint", label: "Creator can print more tokens", status: "fail", detail: "Mint authority is still active. The creator can mint new supply at any time and dilute every holder.", weight: 3 }
          : { id: "mint", label: "Mint authority unknown", status: "unknown", detail: "Coingecko couldn't determine whether new tokens can be minted.", weight: 3 },
    );
    // 2. Freeze authority
    checks.push(
      info.freezeAuthority === "no"
        ? { id: "freeze", label: "Your tokens can't be frozen", status: "pass", detail: "Freeze authority is revoked.", weight: 3 }
        : info.freezeAuthority === "yes"
          ? known
            ? { id: "freeze", label: `${cap(known.issuer)} can freeze accounts`, status: "info", detail: knownFreezeDetail(known, sym), weight: 3 }
            : { id: "freeze", label: "Creator can freeze your tokens", status: "fail", detail: "Freeze authority is active. The creator can stop any wallet from selling or moving the token.", weight: 3 }
          : { id: "freeze", label: "Freeze authority unknown", status: "unknown", detail: "Coingecko couldn't determine whether accounts can be frozen.", weight: 3 },
    );
    // 3. Honeypot
    if (info.honeypot === "yes")
      checks.push({ id: "honeypot", label: "Flagged as a honeypot", status: "fail", detail: "Coingecko flags this token as a honeypot: buying may work but selling may not.", weight: 3 });
    else if (info.honeypot === "no") checks.push({ id: "honeypot", label: "Not flagged as a honeypot", status: "pass", detail: "No honeypot flag from Coingecko.", weight: 1 });

    // 4. Concentration
    if (info.distribution) {
      const t = info.distribution.top10;
      checks.push(
        known && t > 50
          ? { id: "concentration", label: "Held mostly by a few large wallets", status: "info", detail: `The top 10 holders own ${fmtPct(t)} of the supply. For a token issued by ${known.issuer}, these are usually its treasury, exchanges and lending pools rather than insiders who could dump.`, weight: 2 }
          : {
              id: "concentration",
              label: t > 75 ? "A few wallets own most of it" : t > 50 ? "Ownership is fairly concentrated" : "Ownership is spread out",
              status: t > 75 ? "fail" : t > 50 ? "warn" : "pass",
              detail: `The top 10 holders own ${fmtPct(t)} of the supply. This can include liquidity pools and exchanges, so check the holder list below.`,
              weight: 2,
            },
      );
    }
    // 5. Developer holding
    if (info.developerHoldingPct != null) {
      const d = info.developerHoldingPct;
      checks.push({
        id: "dev",
        label: d > 10 ? "Creator still holds a large share" : d > 3 ? "Creator holds a noticeable share" : "Creator holds little or none",
        status: d > 10 ? "fail" : d > 3 ? "warn" : "pass",
        detail: `The creator wallet holds ${fmtPct(d)} of the supply.`,
        weight: 2,
      });
    }
    // 6. Trust score
    if (info.gtScore != null) {
      const s = info.gtScore;
      checks.push({
        id: "score",
        label: s >= 60 ? "Good trust score" : s >= 30 ? "Middling trust score" : "Low trust score",
        status: s >= 60 ? "pass" : s >= 30 ? "warn" : "fail",
        detail: `GeckoTerminal score ${s.toFixed(0)}/100 (pool, transactions, creation, info and holders combined)${info.gtVerified ? ", verified token" : ""}.`,
        weight: 1,
      });
    }
  }

  if (chain) checks.push(...extensionChecks(chain, known, sym));

  // 7. Liquidity depth
  // Count only pools with believable reserves; Coingecko's token total includes overstated ones.
  const liq = pools && pools.length ? credibleLiquidity(pools) : token?.liquidityUsd;
  const fake = (pools ?? []).filter((p) => isSuspiciousPool(p));
  if (fake.length) {
    checks.push({
      id: "fake-liquidity",
      label: "Reported liquidity is overstated",
      status: "warn",
      detail: `${plural(fake.length, "pool")} report${fake.length === 1 ? "s" : ""} far more liquidity than ${fake.length === 1 ? "its" : "their"} trading supports (${fmtUsd(fake[0].reserveUsd)} with ${fmtUsd(fake[0].volume24h)} traded in 24h). Don't trust the headline number; the real depth is measured with a live sale quote below.`,
      weight: 1,
    });
  }
  // When reserves can't be trusted, a real $10k sale quote is the better measure.
  if (fake.length && depth) {
    const lossPct = depth.ok ? Math.max(0, depth.loss * 100) : 100;
    checks.push({
      id: "liquidity",
      label: !depth.ok ? "Can't absorb a larger sale" : lossPct > 10 ? "Shallow market" : lossPct > 3 ? "Moderate depth" : "Real depth confirmed",
      status: !depth.ok || lossPct > 10 ? "fail" : lossPct > 3 ? "warn" : "pass",
      detail: depth.ok
        ? `Measured, not reported: selling ${fmtUsd(depth.sizeUsd)} would return ${fmtUsd(depth.receivedUsd)} (${depth.loss <= 0 ? "at or above the listed price" : `${fmtPct(lossPct)} lost to price impact`}).`
        : `No route can sell ${fmtUsd(depth.sizeUsd)} of it (${depth.error}).`,
      weight: 2,
    });
  } else if (liq != null) {
    checks.push({
      id: "liquidity",
      label: liq < 10_000 ? "Very little liquidity" : liq < 100_000 ? "Thin liquidity" : "Healthy liquidity",
      status: liq < 10_000 ? "fail" : liq < 100_000 ? "warn" : "pass",
      detail: `${fmtUsd(liq)} sits in its pools. Small pools mean big price drops when anyone sells.`,
      weight: 2,
    });
  }

  if (pools && pools.length) {
    // 8. Pool age
    const created = pools.map((p) => (p.createdAt ? new Date(p.createdAt).getTime() : NaN)).filter(Number.isFinite);
    if (created.length) {
      const ageDays = (now - Math.min(...created)) / 86_400_000;
      checks.push({
        id: "age",
        label: ageDays < 1 ? "Brand new (under a day old)" : ageDays < 7 ? "Very young (under a week)" : "Has been trading a while",
        status: ageDays < 1 ? "fail" : ageDays < 7 ? "warn" : "pass",
        detail: `Its oldest pool is ${plural(ageDays < 1 ? Math.max(1, Math.round(ageDays * 24)) : Math.round(ageDays), ageDays < 1 ? "hour" : "day")} old. Most rugs happen in the first days.`,
        weight: 1,
      });
    }
    // 9. Buy/sell pressure, and the honeypot pattern of buys with no sells
    const buys = pools.reduce((s, p) => s + p.buys24h, 0);
    const sells = pools.reduce((s, p) => s + p.sells24h, 0);
    if (buys + sells > 0) {
      if (buys > 20 && sells === 0)
        checks.push({ id: "pressure", label: "Lots of buys, zero sells", status: "fail", detail: `${buys} buys and no sells in 24h. That pattern often means holders can't sell.`, weight: 3 });
      else {
        const ratio = sells / Math.max(buys, 1);
        checks.push({
          id: "pressure",
          label: ratio > 1.5 ? "Heavy selling right now" : "Normal buy and sell activity",
          status: ratio > 1.5 ? "warn" : "pass",
          detail: `${buys.toLocaleString()} buys vs ${sells.toLocaleString()} sells in the last 24h.`,
          weight: 1,
        });
      }
    }
    // 10. Activity
    const vol = pools.reduce((s, p) => s + p.volume24h, 0);
    checks.push({
      id: "activity",
      label: vol < 1_000 ? "Barely traded" : "Actively traded",
      status: vol < 1_000 ? "warn" : "pass",
      detail: `${fmtUsd(vol)} traded in the last 24h.`,
      weight: 1,
    });
  }

  // 11. Holder trend
  if (holders && holders.length >= 2) {
    const first = holders[0].holders;
    const last = holders[holders.length - 1].holders;
    if (first > 0) {
      const ch = ((last - first) / first) * 100;
      const days = Math.round((holders[holders.length - 1].t - holders[0].t) / 86_400_000);
      checks.push({
        id: "holders",
        label: ch < -10 ? "Holders are leaving" : ch < -2 ? "Holder count slightly down" : ch > 2 ? "Holder count growing" : "Holder count steady",
        status: ch < -10 ? "warn" : "pass",
        detail: `${last.toLocaleString()} holders, ${ch >= 0 ? "+" : ""}${ch.toFixed(1)}% over ${plural(days, "day")}.`,
        weight: 1,
      });
    }
  }
  // Real exit test: a live Jupiter quote to sell a fixed dollar amount.
  if (exit) {
    const size = fmtUsd(exit.sizeUsd);
    if (!exit.ok)
      checks.push({ id: "exit", label: "No way to sell right now", status: "fail", detail: `Jupiter found no route to sell ${size} of it (${exit.error}). Either the liquidity is gone or selling is blocked.`, weight: 3 });
    else {
      const lossPct = Math.max(0, exit.loss * 100);
      checks.push({
        id: "exit",
        label: lossPct > 10 ? "Selling costs a lot" : lossPct > 3 ? "Selling is expensive" : "Sells cleanly",
        status: lossPct > 10 ? "fail" : lossPct > 3 ? "warn" : "pass",
        detail: `A live quote to sell ${size} returns ${fmtUsd(exit.receivedUsd)}, ${exit.loss <= 0 ? "at or above the listed price" : `${fmtPct(lossPct)} under the market price`}.`,
        weight: 2,
      });
    }
  }

  return checks;
}

export function verdict(checks: Check[]): Verdict {
  if (!checks.length) return { level: "unknown", reasons: [], checks };
  const fails = checks.filter((c) => c.status === "fail").sort((a, b) => b.weight - a.weight);
  const warns = checks.filter((c) => c.status === "warn").sort((a, b) => b.weight - a.weight);
  const level = fails.length ? "high" : warns.length >= 2 || warns.some((w) => w.weight >= 2) ? "medium" : "low";
  return { level, reasons: [...fails, ...warns].slice(0, 3), checks };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const shortKey = (k: string) => `${k.slice(0, 4)}…${k.slice(-4)}`;

function knownMintLabel(k: KnownIssuer) {
  return k.kind === "lst" ? "Supply follows SOL deposits" : `${cap(k.issuer)} controls supply`;
}

function knownMintDetail(k: KnownIssuer, sym: string) {
  switch (k.kind) {
    case "stablecoin":
      return `${k.issuer} mints ${sym} when dollars are deposited and burns it when they're redeemed. That's how a regulated stablecoin works, not a rug risk.`;
    case "lst":
      return `New ${sym} is only minted when someone deposits SOL into ${k.issuer === "its stake pool" ? "its stake pool" : `${k.issuer}'s stake pool`}, and burned when SOL is withdrawn. Every liquid staking token works this way.`;
    case "wrapped":
      return `${k.issuer} mints ${sym} when the original asset is locked with it and burns it when that asset is withdrawn. Your ${sym} is only as good as ${k.issuer}'s custody.`;
    case "pool":
      return `${k.issuer}'s program mints ${sym} when liquidity is added and burns it when liquidity is removed.`;
  }
}

function knownFreezeDetail(k: KnownIssuer, sym: string) {
  return k.kind === "stablecoin"
    ? `${k.issuer} can freeze any ${sym} account, for example to comply with sanctions. Normal for a regulated stablecoin, but it means your ${sym} isn't censorship-resistant.`
    : `${cap(k.issuer)} holds the freeze authority, so it can stop a wallet from moving ${sym}. Expected for a token with a known issuer, but it's a power they keep.`;
}

/** Token-2022 extensions that change what holders can do. Known issuers get context instead of a red flag. */
export function extensionChecks(chain: MintFlags, known: KnownIssuer | undefined, sym = "this token"): Check[] {
  const out: Check[] = [];
  const who = known ? cap(known.issuer) : "The creator";
  if (chain.permanentDelegate)
    out.push(
      known
        ? { id: "delegate", label: `${who} can move tokens from any wallet`, status: "info", detail: `${sym} has a permanent delegate held by ${known.issuer}. It can move or burn ${sym} in any wallet without the holder's signature, a compliance power regulated issuers keep.`, weight: 3 }
        : { id: "delegate", label: "Creator can take your tokens", status: "fail", detail: `This Token-2022 mint has a permanent delegate (${shortKey(chain.permanentDelegate)}). It can move or burn tokens in any holder's wallet without their signature.`, weight: 3 },
    );
  if (chain.nonTransferable) out.push({ id: "nontransferable", label: "Can't be sent or sold", status: "fail", detail: "This token is non-transferable. Once you hold it you can't send or sell it.", weight: 3 });
  if (chain.defaultFrozen)
    out.push({ id: "default-frozen", label: "New holders start frozen", status: known ? "info" : "fail", detail: `Accounts that receive ${sym} are frozen until ${known ? known.issuer : "the creator"} unfreezes them, so you may not be able to move or sell it.`, weight: 3 });
  if (chain.pausable)
    out.push(
      chain.pausable.paused
        ? { id: "paused", label: "Transfers are paused", status: "fail", detail: `${who} has paused all transfers of ${sym}. Nobody can sell it right now.`, weight: 3 }
        : { id: "paused", label: `${who} can pause all transfers`, status: known ? "info" : "warn", detail: `${who} can stop every transfer of ${sym} at any time, which would block selling.`, weight: 2 },
    );
  const fee = chain.transferFee;
  if (fee && fee.bps > 0)
    out.push({ id: "transfer-fee", label: `Every transfer pays a ${fmtPct(fee.bps / 100)} fee`, status: known ? "info" : fee.bps >= 1000 ? "fail" : "warn", detail: `The token takes ${fmtPct(fee.bps / 100)} of every transfer, including when you buy or sell${fee.changeable ? `, and ${known ? known.issuer : "the creator"} can change the rate` : ""}.`, weight: 2 });
  else if (fee?.changeable)
    out.push({ id: "transfer-fee", label: `${who} can add a transfer fee`, status: known ? "info" : "warn", detail: `There's no fee today, but ${known ? known.issuer : "the creator"} can switch one on for every transfer of ${sym}.`, weight: 1 });
  const hook = chain.transferHook;
  if (hook?.program)
    out.push({ id: "transfer-hook", label: known ? `Transfers run ${known.issuer}'s program` : "Transfers run the creator's program", status: known ? "info" : "warn", detail: `Every transfer of ${sym} calls program ${shortKey(hook.program)}. That program can block or tax sales.`, weight: 2 });
  else if (hook?.changeable)
    out.push({ id: "transfer-hook", label: `${who} can add transfer rules`, status: known ? "info" : "warn", detail: `No transfer program is set today, but ${known ? known.issuer : "the creator"} can attach one that runs on every transfer and could block sales.`, weight: 1 });
  return out;
}
