// Public receipts ledger: every live (non-simulated) Telegraph purchase DelayClaim made, so anyone can
// re-check them with `npm run verify-receipts` (no wallet or key needed).
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { keccak256, toBytes } from "viem";

export const LEDGER = "evidence/receipts.json";

/** Rows for the ledger from one agent or watch result. Simulated runs are never recorded. */
export function rowsFromResult(result) {
  if (!result || result.simulated) return [];
  const flight = result.trip ? `${result.trip.flight} ${result.trip.from}-${result.trip.to} ${result.trip.date}` : result.label ?? null;
  const rows = [];
  for (const p of result.purchases || []) {
    if (!p.signal_hash || p.simulated) continue;
    rows.push({ signal_hash: p.signal_hash, receipt_hash: p.receipt?.receipt_hash ?? null, tx_hash: p.receipt?.tx_hash ?? null,
      intent: p.intent, provider: p.provider, price_usd: p.price, vote: p.vote ?? null, flight, kind: p.label, at: p.receipt?.timestamp ? new Date(p.receipt.timestamp * 1000).toISOString() : null });
  }
  for (const c of result.checks || []) {
    if (!c.signal_hash || c.simulated) continue;
    rows.push({ signal_hash: c.signal_hash, receipt_hash: c.receipt_hash ?? null, tx_hash: null, intent: "TRAVEL_DISRUPTION_GENERAL",
      provider: c.provider, price_usd: c.price ?? null, vote: c.vote ?? null, flight, kind: `Watch check ${c.n}`, at: c.at ?? null });
  }
  return rows;
}

export function readLedger(file = LEDGER) {
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { wallet: null, node: null, receipts: [] };
}

/** Append rows, skipping signal hashes already recorded. Returns how many were added. */
export function appendToLedger(rows, { wallet, node }, file = LEDGER) {
  const ledger = readLedger(file);
  ledger.wallet ??= wallet; ledger.node ??= node;
  const seen = new Set(ledger.receipts.map((r) => r.signal_hash));
  const fresh = rows.filter((r) => !seen.has(r.signal_hash));
  ledger.receipts.push(...fresh);
  mkdirSync(file.split("/").slice(0, -1).join("/") || ".", { recursive: true });
  writeFileSync(file, JSON.stringify(ledger, null, 2) + "\n");
  return fresh.length;
}

// ---- Independent verification of a signal record, following Telegraph's documented recipe ----
// "The hash is the keccak256 of payload written as compact JSON with its keys sorted, wallet_address in
//  lower case, and <, > and & escaped as \u003c, \u003e and \u0026."
function sortKeys(v) {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === "object") return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])]));
  return v;
}
export function signalHashOf(payload) {
  const p = { ...payload };
  if (typeof p.wallet_address === "string") p.wallet_address = p.wallet_address.toLowerCase();
  const json = JSON.stringify(sortKeys(p)).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
  return keccak256(toBytes(json));
}
