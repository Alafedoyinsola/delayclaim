// SIMULATION provider: same interface as telegraph.js, but nothing is paid and nothing is real.
// It exists so the app can be developed and its UI tested before the wallet is funded.
// Every simulated answer and receipt is marked `simulated: true` and the UI and letter say so.

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fakeHash = (seed) => "0x5151" + Buffer.from(seed).toString("hex").padEnd(60, "0").slice(0, 60);

const SCENARIOS = {
  // Airline blames weather, but the weather was fine. The headline demo.
  "weather-excuse": {
    travel: [
      { disrupted: true, status: "delayed", delay_minutes: 214, reason: "adverse weather" },
      { disrupted: true, status: "delayed", delay_minutes: 208, reason: "adverse weather" },
      { disrupted: true, status: "delayed", delay_minutes: 221, reason: "late inbound aircraft" },
      { disrupted: false, status: "on time", delay_minutes: 0, reason: "" },
    ],
    weather: { condition: "partly cloudy", precipitation_mm: 0.4, temp_max_c: 11, temp_min_c: 5 },
  },
  // Flight-watch demo: delay grows across checks, crosses 3h, then the full agent confirms it.
  "delay-builds": {
    watch: [
      { disrupted: true, status: "delayed", delay_minutes: 35, reason: "adverse weather" },
      { disrupted: true, status: "delayed", delay_minutes: 95, reason: "adverse weather" },
      { disrupted: true, status: "delayed", delay_minutes: 150, reason: "adverse weather" },
      { disrupted: true, status: "delayed", delay_minutes: 195, reason: "adverse weather" },
    ],
    travel: [
      { disrupted: true, status: "delayed", delay_minutes: 197, reason: "adverse weather" },
      { disrupted: true, status: "delayed", delay_minutes: 192, reason: "adverse weather" },
      { disrupted: true, status: "delayed", delay_minutes: 205, reason: "late inbound aircraft" },
      { disrupted: true, status: "delayed", delay_minutes: 199, reason: "adverse weather" },
    ],
    weather: { condition: "light cloud", precipitation_mm: 0.2, temp_max_c: 9, temp_min_c: 4 },
  },
  // Mission 15 test: no provider can actually see the flight. Shapes copied from the first live run.
  "missing-evidence": {
    travel: [
      { disrupted: false, status: "ok", delay_minutes: null, reason: "No live aircraft is transmitting the callsign right now; what happened on that day cannot be confirmed from it." },
      { disrupted: null, status: "unverified", delay_minutes: null, reason: null },
      { disrupted: false, status: "No disruption reported", delay_minutes: 0, reason: "Airline-side, air-traffic or strike delays would not show in these sources." },
      { disrupted: null, status: "unverified", delay_minutes: null, reason: null },
    ],
    weather: { condition: "clear", precipitation_mm: 0 },
  },
  // Mission 15 test: one provider says cancelled, the rest can't see the flight.
  "cancelled-weak": {
    travel: [
      { disrupted: true, status: "cancelled", delay_minutes: 0, reason: "crew shortage" },
      { disrupted: false, status: "ok", delay_minutes: null, reason: "Status cannot be confirmed from live feeds." },
      { disrupted: null, status: "unverified", delay_minutes: null, reason: null },
      { disrupted: false, status: "No disruption reported", delay_minutes: 0, reason: "Airline-side delays would not show in these sources." },
    ],
    weather: { condition: "clear", precipitation_mm: 0 },
  },
  "on-time": {
    travel: [
      { disrupted: false, status: "on time", delay_minutes: 5, reason: "" },
      { disrupted: false, status: "on time", delay_minutes: 0, reason: "" },
    ],
    weather: { condition: "clear", precipitation_mm: 0 },
  },
  "real-storm": {
    travel: [
      { disrupted: true, status: "cancelled", delay_minutes: 0, reason: "storm" },
      { disrupted: true, status: "cancelled", delay_minutes: 0, reason: "severe weather" },
      { disrupted: true, status: "cancelled", delay_minutes: 0, reason: "storm" },
    ],
    weather: { condition: "thunderstorm, heavy rain", precipitation_mm: 41 },
  },
};

export function createSimulator(scenario = "weather-excuse") {
  const s = SCENARIOS[scenario] || SCENARIOS["weather-excuse"];
  let watchIndex = 0;
  const miners = (intent) =>
    Array.from({ length: 5 }, (_, i) => ({ id: `sim-${i + 1}`, slug: `sim-provider-${i + 1}`, name: `Simulated provider ${i + 1}`, rank: i + 1, score: 0.25 - i * 0.03 }));

  return {
    simulated: true,
    scenarios: Object.keys(SCENARIOS),
    async rankedMiners(intent) {
      return miners(intent);
    },
    async quote() {
      return { network: "simulated", amount_uusdc: 10000, price_usd: 0.01 };
    },
    async buy(intent, params, _key, minerId) {
      await sleep(400 + Math.random() * 700);
      const i = Number(String(minerId || "sim-1").split("-")[1]) - 1;
      let result;
      if (intent.startsWith("TRAVEL_DISRUPTION") && s.watch && watchIndex < s.watch.length) {
        // Flight-watch demo: the first calls see the delay growing over time.
        result = { route_or_flight: params.route_or_flight, ...s.watch[watchIndex++] };
      } else if (intent.startsWith("SLA_COMPLIANCE")) {
        // Use case #44: two providers confirm the breach, one can't see a private circuit.
        const sla = [
          { uptime_pct: 99.41, sla_target_pct: 99.9, compliant: false },
          { uptime_pct: 99.38, sla_target_pct: 99.9, compliant: false },
          { uptime_pct: null, sla_target_pct: null, compliant: null, note: "No public data for this circuit; unable to verify." },
        ][i] ?? { uptime_pct: null, compliant: null };
        result = { service: params.service, period: params.period, ...sla };
      } else if (intent.startsWith("CONTRACT_OBLIGATION_AUDIT")) {
        const t = params.contract || "";
        result = { verdict: "obligations_found", summary: "Availability SLA with service credits, maintenance exclusion and claim window.",
          obligations: t.split(/\.\s+/).filter((s) => /guarantees|credit|maintenance|submitted|monitoring/i.test(s)).map((s) => s.trim()), clauses: ["Availability", "Service credits", "Planned maintenance", "Claims"] };
      } else if (intent.startsWith("TRAVEL_DISRUPTION")) {
        const r = s.travel[i];
        if (!r) throw new Error("simulated provider timeout");
        result = { route_or_flight: params.route_or_flight, ...r };
      } else {
        result = { location: params.location, date: params.date, ...s.weather };
      }
      const hash = fakeHash(`${intent}${minerId}${JSON.stringify(params)}`);
      return {
        answer: {
          simulated: true,
          miner_id: minerId || "sim-1",
          miner_name: `Simulated provider ${i + 1}`,
          intent,
          result,
          result_shape: "intent",
          // A field set to null is reported "missing", the way real providers report fields they couldn't fill.
          field_status: Object.fromEntries(Object.keys(result).map((k) => [k, result[k] === null ? "missing" : "ok"])),
          cost_usd: 0.01,
          signal_hash: hash,
        },
        receipt: { simulated: true, receipt_hash: hash, amount_uusdc: "10000", chain: "simulated", intent },
        settlement: null,
      };
    },
    async lookupSignal() {
      return null;
    },
  };
}
