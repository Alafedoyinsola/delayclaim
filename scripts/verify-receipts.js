// Re-checks every receipt in evidence/receipts.json against the Telegraph node. No wallet or key needed.
//   npm run verify-receipts
// For each signal it: fetches GET /engine/v1/signal/{hash}, re-computes the keccak-256 hash of the
// returned payload itself (Telegraph's documented recipe), and checks the paying wallet and Intent match.
import { readLedger, signalHashOf } from "../src/ledger.js";

const ledger = readLedger();
const node = process.env.TELEGRAPH_NODE || ledger.node || "https://devnode.telegraphprotocol.com";
const wallet = (ledger.wallet || "").toLowerCase();
if (!ledger.receipts.length) { console.log("No receipts in evidence/receipts.json yet."); process.exit(0); }

console.log(`Checking ${ledger.receipts.length} receipts against ${node}\nPaying wallet: ${ledger.wallet}\n`);
let ok = 0, total = 0;
for (const r of ledger.receipts) {
  total++;
  let status, detail = "";
  try {
    const res = await fetch(`${node}/engine/v1/signal/${r.signal_hash}`, { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) { status = "MISSING"; detail = `node answered ${res.status}`; }
    else {
      const s = await res.json();
      const recomputed = signalHashOf(s.payload);
      const hashOk = recomputed === r.signal_hash;
      const walletOk = !wallet || (s.payload.wallet_address || "").toLowerCase() === wallet;
      const intentOk = s.payload.intent_id === r.intent;
      status = hashOk && walletOk && intentOk ? "VERIFIED" : "MISMATCH";
      if (!hashOk) detail += " hash differs;";
      if (!walletOk) detail += " paid by another wallet;";
      if (!intentOk) detail += ` intent is ${s.payload.intent_id};`;
      if (status === "VERIFIED") { ok++; detail = `${s.payload.miner_slug} · ${s.signal?.created_at ?? ""}`; }
    }
  } catch (e) { status = "ERROR"; detail = e.message; }
  console.log(`${status.padEnd(8)} ${r.signal_hash.slice(0, 18)}…  ${r.intent.padEnd(32)} ${(r.kind || "").padEnd(16)} ${detail}`);
}
const spent = ledger.receipts.reduce((s, r) => s + (r.price_usd || 0), 0);
console.log(`\n${ok}/${total} receipts verified independently. Recorded spend: $${spent.toFixed(2)} (test USDC).`);
process.exit(ok === total ? 0 : 1);
