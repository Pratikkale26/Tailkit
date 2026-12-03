import { afterEach, describe, expect, it, vi } from "vitest";
import { getQuote, isNoRoute, QuoteError } from "@/lib/jupiter";

const reply = (status: number, body: unknown) => vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
afterEach(() => vi.unstubAllGlobals());

describe("getQuote errors", () => {
  it("marks Jupiter's real 'no route' answers as definitive", async () => {
    // Bodies captured from lite-api.jup.ag on 3 Dec 2026.
    for (const body of [
      { error: "The token H2aR… is not tradable", errorCode: "TOKEN_NOT_TRADABLE" },
      { error: "No routes found", errorCode: "NO_ROUTES_FOUND" },
    ]) {
      vi.stubGlobal("fetch", reply(400, body));
      const e = await getQuote("M", BigInt(1)).catch((x) => x);
      expect(e).toBeInstanceOf(QuoteError);
      expect(isNoRoute(e)).toBe(true);
    }
  });
  it("does not treat server errors or network failures as 'no route'", async () => {
    vi.stubGlobal("fetch", reply(500, { error: "internal" }));
    expect(isNoRoute(await getQuote("M", BigInt(1)).catch((x) => x))).toBe(false);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    const e = await getQuote("M", BigInt(1)).catch((x) => x);
    expect(e).toBeInstanceOf(QuoteError);
    expect(isNoRoute(e)).toBe(false);
  });
  it("retries a 429 and succeeds", async () => {
    const f = vi.fn().mockResolvedValueOnce(new Response("{}", { status: 429 })).mockResolvedValueOnce(new Response(JSON.stringify({ outAmount: "5" }), { status: 200 }));
    vi.stubGlobal("fetch", f);
    vi.useFakeTimers();
    const p = getQuote("M", BigInt(1));
    await vi.advanceTimersByTimeAsync(1000);
    expect((await p).outAmount).toBe("5");
    expect(f).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
});
