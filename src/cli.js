#!/usr/bin/env node
// DelayClaim agent: flight details in -> verified disruption bought from Telegraph -> claim letter out.
//
//   npm run claim -- --flight BA117 --from LHR --to JFK --date 2026-11-28 --name "Ada Obi"
//   npm run claim -- --flight BA117 --from LHR --to JFK --date 2026-11-28 --dry-run   (free: shows price only)

import "dotenv/config";
import { parseArgs } from "node:util";
import { mkdir, writeFile } from "node:fs/promises";
import { AIRPORTS } from "./airports.js";
import { quote, buy, lookupSignal, NODE } from "./telegraph.js";
import { assess } from "./compensation.js";
import { draftClaim } from "./claim.js";

const INTENT = "TRAVEL_DISRUPTION_GENERAL";

const { values: a } = parseArgs({
  options: {
    flight: { type: "string" },
    from: { type: "string" },
    to: { type: "string" },
    date: { type: "string" },
    name: { type: "string" },
    airline: { type: "string" },
    booking: { type: "string" },
    km: { type: "string" },
    "eu-carrier": { type: "boolean", default: false },
    "dry-run": { type: "boolean", default: false },
    help: { type: "boolean", short: "h", default: false },
  },
});

function fail(msg) {
  console.error(`\n✖ ${msg}\n`);
  process.exit(1);
}

if (a.help || !a.flight || !a.from || !a.to || !a.date) {
  console.log(`Usage: npm run claim -- --flight <BA117> --from <LHR> --to <JFK> --date <YYYY-MM-DD> [options]

Options:
  --name "<passenger>"   Name for the claim letter
  --airline "<name>"     Airline name for the letter
  --booking <ref>        Booking reference
  --km <distance>        Flight distance, if an airport is not in the built-in table
  --eu-carrier           The airline is EU/UK based (needed for flights INTO the EU/UK)
  --dry-run              Free: show the Telegraph price, do not pay`);
  process.exit(a.help ? 0 : 1);
}

// ---- 1. Validate input before spending anything ----
const trip = {
  flight: a.flight.toUpperCase().replace(/\s+/g, ""),
  from: a.from.toUpperCase(),
  to: a.to.toUpperCase(),
  date: a.date,
  passenger: a.name,
  airline: a.airline,
  booking: a.booking,
  euUkCarrier: a["eu-carrier"],
  distanceKmOverride: a.km ? Number(a.km) : undefined,
};
if (!/^[A-Z0-9]{2}\d{1,4}[A-Z]?$/.test(trip.flight)) fail(`"${a.flight}" does not look like a flight number (e.g. BA117).`);
if (!/^\d{4}-\d{2}-\d{2}$/.test(trip.date) || isNaN(Date.parse(trip.date))) fail(`Date must be YYYY-MM-DD, got "${a.date}".`);
if (new Date(trip.date) > new Date()) fail("That date is in the future. You can only claim for a flight that has happened.");
for (const code of [trip.from, trip.to]) {
  if (!AIRPORTS[code] && trip.distanceKmOverride == null) fail(`Airport ${code} is not in the built-in table. Add --km <distance>.`);
}
if (trip.distanceKmOverride != null && !(trip.distanceKmOverride > 0)) fail("--km must be a positive number.");

const params = { route_or_flight: `${trip.flight} ${trip.from}-${trip.to} on ${trip.date}` };
console.log(`\n✈  ${trip.flight} ${trip.from} → ${trip.to} on ${trip.date}`);

// ---- 2. Price check (free) ----
const q = await quote(INTENT, params).catch((e) => fail(`Could not reach Telegraph: ${e.message}`));
console.log(`💲 Telegraph quote for ${INTENT}: $${q.price_usd} on ${q.network}`);
if (a["dry-run"]) {
  console.log("\nDry run: nothing was paid. Remove --dry-run to buy the verified report.\n");
  process.exit(0);
}

// ---- 3. Buy the verified disruption report (autonomous machine-to-machine payment) ----
console.log("🔎 Buying verified disruption report through Telegraph…");
const evidence = await buy(INTENT, params, process.env.EVM_PRIVATE_KEY).catch((e) => fail(e.message));
evidence.node = NODE;
const { answer, receipt } = evidence;
console.log(`🧾 Paid ${receipt ? Number(receipt.amount_uusdc) / 1e6 : answer.cost_usd} USDC · provider ${answer.miner_name ?? answer.miner_id} · signal ${answer.signal_hash}`);

const facts = answer.result || {};
if (answer.field_status?.disrupted !== "ok") {
  fail(
    `The provider answered but did not give a usable "disrupted" verdict (field_status: ${JSON.stringify(answer.field_status)}).\n` +
      `  No claim drafted. Telegraph bills answers that arrive, so this cost ${answer.cost_usd} USDC. Try again later.`
  );
}
console.log(`📋 Verified: disrupted=${facts.disrupted} status="${facts.status ?? ""}" delay=${facts.delay_minutes ?? "?"} min reason="${facts.reason ?? ""}"`);

// ---- 4. Independently re-check the record exists on the node ----
const signal = answer.signal_hash ? await lookupSignal(answer.signal_hash) : null;
console.log(signal ? "✔ Signal record found on the Telegraph node." : "⚠ Could not look up the signal record (continuing).");

// ---- 5. Decide what the passenger is owed ----
const assessment = assess(trip, facts);
console.log(`⚖  ${assessment.explanation}`);
for (const c of assessment.caveats || []) console.log(`   • ${c}`);

// ---- 6. Save evidence (always) and the claim letter (if eligible) ----
await mkdir("claims", { recursive: true });
const base = `claims/${trip.flight}-${trip.date}`;
await writeFile(`${base}.json`, JSON.stringify({ trip, params, answer, receipt, settlement: evidence.settlement, signal_found: !!signal, assessment }, null, 2));
if (assessment.eligible) {
  await writeFile(`${base}.md`, draftClaim({ trip, facts, assessment, evidence }));
  console.log(`\n✅ Claim for ${assessment.amount_display} drafted: ${base}.md  (evidence: ${base}.json)\n`);
} else {
  console.log(`\nNo claim drafted. Evidence saved to ${base}.json\n`);
}
