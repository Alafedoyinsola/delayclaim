#!/usr/bin/env node
// DelayClaim from the terminal.
//
//   npm run claim -- --flight BA117 --from LHR --to JFK --date 2026-11-28 --name "Ada Obi"
//   npm run claim -- ... --dry-run     free: shows the price only
//   npm run claim -- ... --simulate    no wallet needed: fake data, clearly labelled

import "dotenv/config";
import { parseArgs } from "node:util";
import { mkdir, writeFile } from "node:fs/promises";
import * as telegraph from "./telegraph.js";
import { createSimulator } from "./simulate.js";
import { runClaim, validateTrip, TRAVEL_INTENT, loadCooldowns, exportCooldowns } from "./agent.js";
import { existsSync, readFileSync, writeFileSync as writeFileSyncFs, mkdirSync } from "node:fs";
import { watchFlight } from "./watch.js";
import { rowsFromResult, appendToLedger } from "./ledger.js";
import { privateKeyToAccount } from "viem/accounts";

const { values: a } = parseArgs({
  options: {
    flight: { type: "string" }, from: { type: "string" }, to: { type: "string" }, date: { type: "string" },
    name: { type: "string" }, airline: { type: "string" }, booking: { type: "string" }, km: { type: "string" },
    "eu-carrier": { type: "boolean", default: false },
    "dry-run": { type: "boolean", default: false },
    simulate: { type: "boolean", default: false },
    scenario: { type: "string", default: "weather-excuse" },
    sources: { type: "string", default: "4" },
    watch: { type: "boolean", default: false },
    every: { type: "string" },
    "max-checks": { type: "string", default: "6" },
    threshold: { type: "string", default: "180" },
    help: { type: "boolean", short: "h", default: false },
  },
});

if (a.help || !a.flight) {
  console.log(`Usage: npm run claim -- --flight <BA117> --from <LHR> --to <JFK> --date <YYYY-MM-DD> [options]

  --name "<passenger>"  --airline "<name>"  --booking <ref>
  --km <distance>       if an airport is not in the built-in table
  --eu-carrier          the airline is EU/UK based (needed for flights INTO the EU/UK; the web form's "Airline is EU or UK based" box)
  --sources <n>         how many independent providers to ask (default 4)
  --dry-run             free: show the Telegraph price, pay nothing
  --simulate            no wallet: simulated data, clearly labelled
  --scenario <name>     with --simulate: weather-excuse | on-time | real-storm | delay-builds
  --watch               watch the flight: one $0.01 check per interval, full investigation once it crosses the threshold
  --every <seconds>     with --watch: check interval (default 600, or 3 when simulating)
  --max-checks <n>      with --watch: stop after n checks (default 6, max 24)
  --threshold <min>     with --watch: delay that triggers the investigation (default 180)`);
  process.exit(a.help ? 0 : 1);
}

const { trip, errors } = validateTrip({ ...a, euCarrier: a["eu-carrier"] });
if (errors.length) {
  console.error("\n" + errors.map((e) => `✖ ${e}`).join("\n") + "\n");
  process.exit(1);
}

if (a["dry-run"]) {
  const params = { route_or_flight: `${trip.flight} ${trip.from}-${trip.to} on ${trip.date}` };
  const q = await telegraph.quote(TRAVEL_INTENT, params);
  console.log(`\nTelegraph quote for ${TRAVEL_INTENT}: $${q.price_usd} per source on ${q.network}. Nothing paid.\n`);
  process.exit(0);
}

const provider = a.simulate ? createSimulator(a.scenario) : telegraph;
// Providers that took payment and then failed stay skipped across runs (6 h), and every paid failure is logged.
const COOLDOWNS = "evidence/cooldowns.json", FAILED = "evidence/failed-requests.json";
if (!provider.simulated && existsSync(COOLDOWNS)) loadCooldowns(JSON.parse(readFileSync(COOLDOWNS, "utf8")));
const paidFailures = [];
if (provider.simulated) console.log("\n⚠  SIMULATION: nothing is paid and the data is fake.\n");

const icons = { "watch-start": "👁 ", "watch-trigger": "🚨", "watch-end": "⏹ ", step: "▸", budget: "💰", providers: "📡", buying: "…", bought: "🧾", skip: "↷", failed: "✖", decision: "⚑", consensus: "🤝", assessment: "⚖ ", weather: "🌦", claim: "✉", done: "✔" };
function emit(e) {
  const i = icons[e.type] || "·";
  if (e.type === "failed" && e.paid && !e.simulated) paidFailures.push({ at: new Date().toISOString(), intent: e.intent, provider: e.provider, miner_id: e.miner_id, price_usd: e.price, flight: `${trip.flight} ${trip.from}-${trip.to} ${trip.date}`, error: e.text });
  switch (e.type) {
    case "providers": return console.log(`${i} ${e.count} providers serve ${e.intent}. Top ranked: ${e.top.slice(0, 4).map((m) => m.slug).join(", ")}`);
    case "buying": return console.log(`${i} buying ${e.label.toLowerCase()} from ${e.provider}${e.rank ? ` (#${e.rank})` : ""} for $${e.price}`);
    case "bought": {
      const r = e.result || {};
      const f = e.intent.startsWith("TRAVEL") ? `${r.status ?? "?"} ${r.delay_minutes ?? ""}min ${r.reason ? `"${r.reason}"` : ""}` : `${r.condition ?? "?"} ${r.precipitation_mm ?? "?"}mm`;
      return console.log(`${i} ${e.provider}: ${f}  · $${e.price} · signal ${String(e.signal_hash).slice(0, 14)}…`);
    }
    case "consensus": return console.log(`${i} ${e.explanation} Evidence: ${e.strength.toUpperCase()}${e.notes?.length ? "\n   " + e.notes.join("\n   ") : ""}`);
    case "assessment": return console.log(`${i} ${e.explanation}`);
    case "weather": return console.log(`${i} ${e.explanation}${e.lines ? "\n   " + e.lines.join("\n   ") : ""}`);
    case "watch-check": {
      const t = new Date(e.at).toLocaleTimeString();
      if (e.vote === "failed" || e.vote === "unavailable") return console.log(`👁  check ${e.n} · ${t} · ${e.provider}: ${e.vote}, rotating to another provider`);
      const bar = "█".repeat(Math.min(20, Math.round((e.delay_minutes / e.thresholdMinutes) * 20))).padEnd(20, "░");
      const note = e.vote === "inconclusive" ? " (provider can't see it; rotating)" : "";
      return console.log(`👁  check ${e.n} · ${t} · ${e.status ?? "?"} ${e.delay_minutes} min [${bar}] ${e.vote}${note} · spent $${e.watchSpent.toFixed(2)}`);
    }
    case "readiness": return console.log(e.ready ? "📨 Ready to send once you authorize it." : `⛔ Not ready to send:\n   ${e.blockers.join("\n   ")}`);
    case "claim": return;
    case "done": return console.log(`${i} Done. ${e.purchases} purchases, $${e.spent.toFixed(2)} of $${e.budget.toFixed(2)} budget spent.`);
    default: return console.log(`${i} ${e.text}`);
  }
}

try {
  const opts = { provider, privateKey: process.env.EVM_PRIVATE_KEY, emit };
  const result = a.watch
    ? await watchFlight(trip, {
        ...opts,
        intervalMs: 1000 * (Number(a.every) || (provider.simulated ? 3 : 600)),
        maxChecks: Math.min(24, Number(a["max-checks"]) || 6),
        thresholdMinutes: Number(a.threshold) || 180,
      })
    : await runClaim(trip, { ...opts, sources: Number(a.sources) || 4 });
  await mkdir("claims", { recursive: true });
  const base = `claims/${trip.flight}-${trip.date}${provider.simulated ? "-SIMULATED" : ""}`;
  await writeFile(`${base}.json`, JSON.stringify(result, null, 2));
  // Live receipts go into the public ledger so anyone can re-check them with `npm run verify-receipts`.
  const rows = rowsFromResult(result);
  if (rows.length) {
    const wallet = process.env.EVM_PRIVATE_KEY ? privateKeyToAccount(process.env.EVM_PRIVATE_KEY).address : null;
    const added = appendToLedger(rows, { wallet, node: telegraph.NODE });
    console.log(`🧾 ${added} receipt(s) added to evidence/receipts.json (check them with npm run verify-receipts)`);
  }
  if (!provider.simulated) {
    mkdirSync("evidence", { recursive: true });
    writeFileSyncFs(COOLDOWNS, JSON.stringify(exportCooldowns(), null, 2) + "\n");
    if (paidFailures.length) {
      const all = existsSync(FAILED) ? JSON.parse(readFileSync(FAILED, "utf8")) : [];
      writeFileSyncFs(FAILED, JSON.stringify([...all, ...paidFailures], null, 2) + "\n");
      console.log(`⚠  ${paidFailures.length} paid request(s) failed upstream; logged in ${FAILED}`);
    }
  }
  if (result.claim) {
    await writeFile(`${base}.md`, result.claim);
    console.log(`\n✅ Claim for ${result.assessment.amount_display} drafted: ${base}.md\n`);
  } else {
    console.log(`\nNo claim drafted. Evidence saved to ${base}.json\n`);
  }
} catch (e) {
  console.error(`\n✖ ${e.message}\n`);
  process.exit(1);
}
