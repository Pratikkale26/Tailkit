// Dev check: builds real cleanup transactions for any wallet and simulates them on mainnet
// (no signature needed, nothing is sent). Usage: npx tsx scripts/simulate-cleanup.mts <wallet>
import { Connection, PublicKey } from "@solana/web3.js";
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID, createBurnCheckedInstruction, createCloseAccountInstruction } from "@solana/spl-token";
import { buildTx, getTokenAccounts, packInstructions } from "../src/lib/solana.ts";

const rpc = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
const owner = new PublicKey(process.argv[2]);
const conn = new Connection(rpc, "confirmed");

const accts = await getTokenAccounts(conn, owner);
const empty = accts.filter((a) => a.amountRaw === 0n && !a.frozen && a.withheldFees === 0n && !a.blockingExtensions.length);
const withBal = accts.filter((a) => a.amountRaw > 0n && !a.frozen).slice(0, 3);
const groups = [
  ...empty.map((a) => ({ key: a.pubkey, cu: 4_000, ixs: [createCloseAccountInstruction(new PublicKey(a.pubkey), owner, owner, [], a.program === "token2022" ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID)] })),
  ...withBal.map((a) => {
    const pid = a.program === "token2022" ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID;
    return { key: a.pubkey, cu: 9_000, ixs: [createBurnCheckedInstruction(new PublicKey(a.pubkey), new PublicKey(a.mint), owner, a.amountRaw, a.decimals, [], pid), createCloseAccountInstruction(new PublicKey(a.pubkey), owner, owner, [], pid)] };
  }),
];
const packed = packInstructions(owner, groups);
console.log(`${accts.length} accounts, ${empty.length} empty, ${withBal.length} burn tests → ${packed.length} transactions`);
const { blockhash } = await conn.getLatestBlockhash();
for (const [i, p] of packed.entries()) {
  const tx = buildTx(owner, p.ixs, blockhash);
  const sim = await conn.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true });
  const size = tx.serialize().length;
  console.log(`tx ${i + 1}: ${p.keys.length} actions, ${size} bytes, CU used ${sim.value.unitsConsumed}, err=${JSON.stringify(sim.value.err)}`);
  if (sim.value.err) console.log(sim.value.logs?.slice(-4).join("\n"));
}
