// The share link for a Solana Wrapped card carries the card's numbers in its query string,
// so the page can set the card as its preview image without storing anything.
export const CARD_KEYS = ["y", "t", "l", "tx", "d", "s", "tk", "m", "top", "mo", "sc", "w"] as const;

/** Only the card's own keys, each a single string of bounded length (the card route clamps them again). */
export function cardQuery(params: Record<string, string | string[] | undefined>): URLSearchParams {
  const out = new URLSearchParams();
  for (const k of CARD_KEYS) {
    const v = params[k];
    const s = Array.isArray(v) ? v[0] : v;
    if (s != null && s !== "") out.set(k, s.slice(0, 120));
  }
  return out;
}
