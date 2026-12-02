#!/usr/bin/env node
// Use case #44 from the terminal.
//   npm run sla                                   list the demo cases
//   npm run sla -- --case valid-unannounced-outage --simulate
//   npm run sla -- --case valid-unannounced-outage        (live: buys real Telegraph evidence, ~$0.04)
import "dotenv/config";
import { parseArgs } from "node:util";
import { mkdir, writeFile } from "node:fs/promises";
import { privateKeyToAccount } from "viem/accounts";
import * as telegraph from "../telegraph.js";
import { createSimulator } from "../simulate.js";
import { CASES, caseById } from "./cases.js";
import { runSlaClaim } from "./agent.js";
import { rowsFromResult, appendToLedger } from "../ledger.js";

const { values: a } = parseArgs({ options: { case: { type: "string" }, simulate: { type: "boolean", default: false }, all: { type: "boolean", default: false } } });

if (!a.case && !a.all) {
  console.log("Use case #44 demo cases (simulated Statseeker-style monitoring, fictional circuits):\n");
  for (const c of CASES) console.log(`  ${c.id.padEnd(30)} ${c.title}  [expect: ${c.expected.decision}]`);
  console.log("\nnpm run sla -- --case <id> [--simulate]   or   --all");
  process.exit(0);
}

const provider = a.simulate ? createSimulator() : telegraph;
const icons = { step: "▸", budget: "💰", buying: "…", bought: "🧾", skip: "↷", failed: "✖", decision: "⚑", "sla-consensus": "🤝", "contract-check": "📄", done: "✔" };
function emit(e) {
  const i = icons[e.type] || "·";
  switch (e.type) {
    case "sla-assessment": return console.log(`⚖  ${e.decision.toUpperCase()}: uptime ${e.uptime_pct}% vs ${e.target_pct}% target · credit ${e.currency} ${e.credit}\n   ${e.reasons.join("\n   ")}`);
    case "buying": return console.log(`${i} ${e.label.toLowerCase()} from ${e.provider}${e.rank ? ` (#${e.rank})` : ""} for $${e.price}`);
    case "bought": { const r = e.result || {}; return console.log(`${i} ${e.provider}: ${e.vote ?? (r.verdict || "read")}${typeof r.uptime_pct === "number" ? `, uptime ${r.uptime_pct}%` : ""} · $${e.price} · signal ${String(e.signal_hash).slice(0, 14)}…`); }
    case "contract-check": return console.log(`${i} Independent contract reading ${e.verdict} with the terms applied (${Object.entries(e.checks).map(([k, v]) => `${k} ${v ? "✓" : "?"}`).join(", ")})`);
    case "readiness": return console.log(e.ready ? "📨 Ready to send once you authorize it." : `⛔ Not ready to send:\n   ${e.blockers.join("\n   ")}`);
    case "claim": return;
    case "done": return console.log(`${i} Done. ${e.purchases} purchases, $${e.spent.toFixed(2)} of $${e.budget.toFixed(2)} budget.`);
    default: return console.log(`${i} ${e.text}`);
  }
}

const list = a.all ? CASES : [caseById(a.case)].filter(Boolean);
if (!list.length) { console.error(`Unknown case "${a.case}". Run npm run sla to list them.`); process.exit(1); }
if (provider.simulated) console.log("\n⚠  SIMULATION: nothing is paid and provider answers are fake.");

for (const k of list) {
  console.log(`\n===== ${k.title}`);
  try {
    const r = await runSlaClaim(k, { provider, privateKey: process.env.EVM_PRIVATE_KEY, emit });
    await mkdir("claims", { recursive: true });
    const base = `claims/sla-${k.id}${provider.simulated ? "-SIMULATED" : ""}`;
    await writeFile(`${base}.json`, JSON.stringify(r, null, 2));
    if (r.claim) await writeFile(`${base}.md`, r.claim);
    const rows = rowsFromResult({ ...r, label: `SLA case ${k.id}` });
    if (rows.length) {
      const wallet = process.env.EVM_PRIVATE_KEY ? privateKeyToAccount(process.env.EVM_PRIVATE_KEY).address : null;
      console.log(`🧾 ${appendToLedger(rows, { wallet, node: telegraph.NODE })} receipt(s) added to evidence/receipts.json`);
    }
    console.log(r.claim ? `✅ Credit request drafted: ${base}.md` : `No credit request drafted. Evidence: ${base}.json`);
  } catch (e) { console.error(`✖ ${e.message}`); process.exitCode = 1; }
}
