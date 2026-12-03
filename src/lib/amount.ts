/** Decimal string (commas allowed) → raw integer units, without float rounding. Null if not a number. */
export function toRaw(amount: string, decimals: number): bigint | null {
  const m = amount.trim().replace(/,/g, "").match(/^(\d*)(?:\.(\d*))?$/);
  if (!m || (!m[1] && !m[2])) return null;
  const frac = (m[2] ?? "").slice(0, decimals).padEnd(decimals, "0");
  return BigInt((m[1] || "0") + frac);
}
