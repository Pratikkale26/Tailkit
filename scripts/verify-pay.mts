// Dev check: runs verifyTransfer over a wallet's recent real transactions (read-only).
// Usage: npx tsx scripts/verify-pay.mts <wallet>
import { Connection, PublicKey } from "@solana/web3.js";
import { verifyTransfer, transferUrl, tokenAmount, toBaseUnits } from "../src/lib/solana-pay.ts";

const conn = new Connection(process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com", "confirmed");
const wallet = process.argv[2];
const sigs = await conn.getSignaturesForAddress(new PublicKey(wallet), { limit: 12 });
for (const s of sigs) {
  const tx = await conn.getParsedTransaction(s.signature, { maxSupportedTransactionVersion: 1 }).catch((e) => { console.log(s.signature.slice(0, 10), "ERR", String(e).slice(0, 90)); return null; });
  if (!tx) continue;
  const usdc = verifyTransfer(tx, wallet, "usdc", 1n);
  const sol = verifyTransfer(tx, wallet, "sol", 1n);
  console.log(s.signature.slice(0, 10), "usdc:", usdc.ok ? `+${usdc.received}` : usdc.reason.slice(0, 50), "| sol:", sol.ok ? `+${sol.received}` : sol.reason.slice(0, 50));
}
console.log(transferUrl({ recipient: wallet, amount: tokenAmount(1000, 92.9, "usdc"), token: "usdc", reference: "11111111111111111111111111111112", label: "Pratik's Café", message: "Order #12" }));
console.log("10.76 USDC base units:", toBaseUnits("10.76", 6), "| ₹1000 @ ₹92.9/USDC →", tokenAmount(1000, 92.9, "usdc"));
