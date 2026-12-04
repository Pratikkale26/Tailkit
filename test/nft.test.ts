import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { classifyNft, matchCollections, parseAssets, type DasAsset, type Nft } from "@/lib/nft";

// 75 NFTs airdropped to a real wallet (owner removed): 73 phishing drops and 2 Meteora position NFTs.
const fixture = JSON.parse(readFileSync(new URL("./fixtures/das-airdropped.json", import.meta.url), "utf8")) as DasAsset[];

const nft = (o: Partial<Nft>): Nft => ({ id: "x", name: "", description: "", collection: null, compressed: false, ...o });

describe("classifyNft on real airdrops", () => {
  const nfts = parseAssets(fixture);
  const kinds = nfts.map((n) => [n.name, classifyNft(n).kind] as const);
  it("keeps the Meteora positions and never calls them scams", () => {
    const pos = kinds.filter(([n]) => n === "Meteora Position NFT");
    expect(pos).toHaveLength(2);
    expect(pos.every(([, k]) => k === "position")).toBe(true);
  });
  it("flags every bait drop as a scam", () => {
    const scams = kinds.filter(([, k]) => k === "scam");
    // The only other non-scam is a compressed NFT with a random name and no text at all.
    const rest = kinds.filter(([n, k]) => k !== "scam" && n !== "Meteora Position NFT");
    expect(rest.map(([n]) => n)).toEqual(["0atZYehoBQJr"]);
    expect(scams).toHaveLength(72);
  });
});

describe("classifyNft", () => {
  it("catches spaced and look-alike domains and hidden characters", () => {
    expect(classifyNft(nft({ name: "AB Early", description: "Check jupnft . com and receive your $1000", compressed: true })).kind).toBe("scam");
    expect(classifyNft(nft({ name: "x", description: "C​heck jupstack․com", compressed: true })).reasons).toContain("Hidden characters in the text, used to slip past filters");
  });
  it("leaves a normal collectible alone", () => {
    expect(classifyNft(nft({ name: "Mad Lads #6867", collection: { address: "J1S9", name: "Mad Lads" } })).kind).toBe("ok");
  });
});

describe("matchCollections", () => {
  const list = [
    { id: "mad-lads", name: "Mad Lads" },
    { id: "claynosaurz", name: "Claynosaurz" },
  ];
  it("matches uncompressed NFTs by collection name and groups them", () => {
    const m = matchCollections(
      [
        nft({ id: "1", name: "Mad Lads #1", collection: { address: "J1S9", name: "Mad Lads" } }),
        nft({ id: "2", name: "Mad Lads #2", collection: { address: "J1S9", name: "Mad Lads" } }),
        nft({ id: "3", name: "Claynosaurz #9", collection: { address: "C1", name: "claynosaurz" } }),
      ],
      list,
    );
    expect(m.map((e) => [e.cg.id, e.items.length])).toEqual([
      ["mad-lads", 2],
      ["claynosaurz", 1],
    ]);
  });
  it("never values a compressed copy or a scam that borrows a real name", () => {
    expect(matchCollections([nft({ name: "Mad Lads #1", compressed: true, collection: { address: "F", name: "Mad Lads" } })], list)).toEqual([]);
    expect(matchCollections([nft({ name: "Mad Lads claim 5000$ madlads.com", collection: { address: "F", name: "Mad Lads" } })], list)).toEqual([]);
  });
});
