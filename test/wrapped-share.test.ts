import { describe, expect, it } from "vitest";
import { cardQuery } from "@/lib/wrapped-share";

describe("Wrapped share link", () => {
  it("keeps only the card's keys, one value each, trimmed", () => {
    const q = cardQuery({ y: "2026", t: "SOL Maxi", mo: "1,2,3", evil: "x", next: "/admin", l: ["first", "second"], tx: "", w: "a".repeat(500) });
    expect([...q.keys()]).toEqual(["y", "t", "l", "mo", "w"]);
    expect(q.get("l")).toBe("first");
    expect(q.get("w")).toHaveLength(120);
  });
});
