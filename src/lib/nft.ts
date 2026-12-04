// Wallet NFTs from the DAS API (getAssetsByOwner), classified as valuable, DeFi position, scam or other,
// and matched to Coingecko's NFT collections for floor prices.

export type DasAsset = {
  id: string;
  interface: string;
  content?: { metadata?: { name?: string; description?: string; symbol?: string }; links?: { image?: string; external_url?: string }; files?: { uri?: string; cdn_uri?: string }[] };
  grouping?: { group_key: string; group_value: string; verified?: boolean; collection_metadata?: { name?: string; image?: string } }[];
  compression?: { compressed?: boolean };
  burnt?: boolean;
};

export type Nft = {
  id: string;
  name: string;
  description: string;
  image?: string;
  externalUrl?: string;
  collection: { address: string; name: string; image?: string } | null;
  compressed: boolean;
};

const FUNGIBLE = new Set(["FungibleToken", "FungibleAsset"]);

export function parseAssets(items: DasAsset[]): Nft[] {
  return items
    .filter((a) => !FUNGIBLE.has(a.interface) && !a.burnt)
    .map((a) => {
      const g = a.grouping?.find((x) => x.group_key === "collection");
      const m = a.content?.metadata ?? {};
      const file = a.content?.files?.[0];
      return {
        id: a.id,
        name: (m.name ?? "").trim() || "Unnamed",
        description: (m.description ?? "").trim(),
        image: file?.cdn_uri || a.content?.links?.image || file?.uri,
        externalUrl: a.content?.links?.external_url || undefined,
        collection: g ? { address: g.group_value, name: (g.collection_metadata?.name ?? "").trim(), image: g.collection_metadata?.image } : null,
        compressed: !!a.compression?.compressed,
      };
    });
}

const INVISIBLE = /[​-‏⁠﻿]/;
// Domains, including the "jupnft . com" and one-dot-leader "jupstack․com" tricks used to dodge filters.
const DOMAIN = /[a-z0-9-]{2,}\s?[.․]\s?(com|io|xyz|vip|app|net|org|site|online|live|fun|gg|me|cc|top|promo|pro|bet|red|lol|club|expert|info|link|click)\b/i;
const BAIT = /\b(claim|airdrop|drop|voucher|reward|gift|bounty|lucky|ticket|giveaway|winner|redeem|bonus|unlock|receive your|for you|visit|pass to access|surprise)\b/i;
const MONEY = /\$\s?\d|\d[\d,]*\s?\$|\b\d{3,}\s?(jup|wif|bome|usdc|usdt|sol|me|w)\b/i;
const POSITION = /\b(position|liquidity|lp)\b.*\bnft\b|\bposition\b/i;

export type Verdict = { kind: "scam" | "suspicious" | "position" | "ok"; reasons: string[] };

/**
 * Scam NFTs are airdropped to push people to phishing sites. They are almost always compressed
 * (they cost a fraction of a cent to mint in bulk) and carry a link, a cash amount or "claim" bait.
 */
export function classifyNft(n: Nft): Verdict {
  const text = `${n.name}\n${n.description}\n${n.collection?.name ?? ""}`;
  const reasons: string[] = [];
  if (INVISIBLE.test(text)) reasons.push("Hidden characters in the text, used to slip past filters");
  if (DOMAIN.test(text) || (n.compressed && n.externalUrl)) reasons.push("Points you to a website");
  if (MONEY.test(text)) reasons.push("Promises a cash or token amount");
  if (BAIT.test(text)) reasons.push("Uses “claim / drop / reward” bait");

  if (!n.compressed && POSITION.test(n.name)) return { kind: "position", reasons: ["Represents a liquidity position, so it can hold real value"] };
  if (n.compressed && reasons.length > 0) return { kind: "scam", reasons };
  if (reasons.length >= 2) return { kind: "scam", reasons };
  if (reasons.length === 1) return { kind: "suspicious", reasons };
  return { kind: "ok", reasons };
}

export type CgNft = { id: string; name: string; symbol?: string };

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]/g, "");

/**
 * Coingecko lists Solana collections without their on-chain address, so they are matched by name.
 * Only uncompressed NFTs in a named collection are matched: fake copies of real collections are
 * nearly always compressed, and a scam is never given a floor price.
 */
export function matchCollections(nfts: Nft[], list: CgNft[]) {
  const byName = new Map<string, CgNft>();
  for (const c of list) {
    const k = norm(c.name);
    if (k.length >= 3 && !byName.has(k)) byName.set(k, c);
  }
  const out = new Map<string, { cg: CgNft; collection: NonNullable<Nft["collection"]>; items: Nft[] }>();
  for (const n of nfts) {
    if (n.compressed || !n.collection?.name || classifyNft(n).kind === "scam") continue;
    const cg = byName.get(norm(n.collection.name));
    if (!cg) continue;
    const e = out.get(n.collection.address) ?? { cg, collection: n.collection, items: [] };
    e.items.push(n);
    out.set(n.collection.address, e);
  }
  return [...out.values()];
}
