import { describe, expect, it } from "vitest";
import { clientIp, rateLimit } from "@/lib/rate-limit";

describe("rateLimit", () => {
  it("allows up to the limit, then asks the caller to wait", () => {
    const t = 1_000_000;
    for (let i = 0; i < 5; i++) expect(rateLimit("a", 5, 60_000, 1, t + i)).toBe(0);
    expect(rateLimit("a", 5, 60_000, 1, t + 10)).toBe(60);
  });
  it("frees capacity as the window slides", () => {
    const t = 2_000_000;
    for (let i = 0; i < 3; i++) rateLimit("b", 3, 1_000, 1, t);
    expect(rateLimit("b", 3, 1_000, 1, t + 500)).toBeGreaterThan(0);
    expect(rateLimit("b", 3, 1_000, 1, t + 1_000)).toBe(0);
  });
  it("counts batch cost and keeps clients separate", () => {
    const t = 3_000_000;
    expect(rateLimit("c", 10, 60_000, 8, t)).toBe(0);
    expect(rateLimit("c", 10, 60_000, 3, t)).toBeGreaterThan(0); // 8 + 3 > 10, rejected and not recorded
    expect(rateLimit("c", 10, 60_000, 2, t)).toBe(0);
    expect(rateLimit("d", 10, 60_000, 10, t)).toBe(0);
  });
  it("reads the first forwarded IP", () => {
    expect(clientIp(new Request("http://x", { headers: { "x-forwarded-for": "1.2.3.4, 10.0.0.1" } }))).toBe("1.2.3.4");
    expect(clientIp(new Request("http://x"))).toBe("local");
  });
});
