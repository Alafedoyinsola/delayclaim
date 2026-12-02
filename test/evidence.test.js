import { test } from "node:test";
import assert from "node:assert/strict";
import { consensus, weatherVerdict, evidenceBudget, worthCorroborating } from "../src/evidence.js";
import { runClaim, validateTrip } from "../src/agent.js";
import { createSimulator } from "../src/simulate.js";

const ans = (disrupted, delay, status = disrupted ? "delayed" : "on time", reason = "") => ({
  result: { disrupted, delay_minutes: delay, status, reason },
  field_status: { disrupted: "ok" },
});

test("consensus: 3 of 4 agree -> strong, median delay", () => {
  const c = consensus([ans(true, 214), ans(true, 208), ans(true, 221), ans(false, 0)]);
  assert.equal(c.verdict.disrupted, true);
  assert.equal(c.verdict.delay_minutes, 214);
  assert.equal(c.strength, "strong");
  assert.equal(c.agreeing, 3);
});

test("consensus: a tie does not claim", () => {
  const c = consensus([ans(true, 200), ans(false, 0)]);
  assert.equal(c.verdict.disrupted, false);
});

test("consensus: unusable answers are ignored", () => {
  const c = consensus([ans(true, 200), { result: {}, field_status: { disrupted: "missing" } }]);
  assert.equal(c.sources, 1);
  assert.equal(c.strength, "weak");
});

test("consensus: none usable -> no verdict", () => {
  assert.equal(consensus([{ result: {}, field_status: {} }]).verdict, null);
});

test("consensus: wide delay spread is not strong", () => {
  const c = consensus([ans(true, 100), ans(true, 300), ans(true, 200)]);
  assert.notEqual(c.strength, "strong");
});

test("consensus: real-world 'can't see it' answers abstain instead of voting", () => {
  // Shapes taken from the first live testnet run.
  const c = consensus([
    ans(false, null, "On time", "No known weather, technical, or staffing issues reported for BA117"),
    { result: { disrupted: null, status: "unverified" }, field_status: { disrupted: "missing" } },
    ans(false, null, "ok", "No live aircraft is transmitting the callsign right now... what happened on that day cannot be confirmed from it."),
    ans(false, 0, "No disruption reported", "Airline-side, air-traffic or strike delays would not show in these sources."),
  ]);
  // The first answer ("No known ... issues reported", no delay figure) used to count as "no". It is not a sighting.
  assert.deepEqual(c.votes, ["inconclusive", "unusable", "inconclusive", "inconclusive"]);
  assert.equal(c.sources, 0);
  assert.equal(c.verdict, null);
});

test("consensus: all inconclusive -> no verdict", () => {
  const c = consensus([ans(false, 0, "ok", "cannot be confirmed")]);
  assert.equal(c.verdict, null);
  assert.equal(c.inconclusive, 1);
});

test("weather: calm vs severe", () => {
  assert.equal(weatherVerdict([{ location: "LHR", result: { condition: "partly cloudy", precipitation_mm: 0.4 } }]).verdict, "calm");
  assert.equal(weatherVerdict([{ location: "LHR", result: { condition: "thunderstorm", precipitation_mm: 3 } }]).verdict, "severe");
  assert.equal(weatherVerdict([{ location: "LHR", result: { condition: "rain", precipitation_mm: 35 } }]).verdict, "severe");
});

test("budget scales with claim value within bounds", () => {
  assert.equal(evidenceBudget(600, 0.1), 0.1);
  assert.equal(evidenceBudget(250, 0.1), 0.05);
  assert.equal(evidenceBudget(50, 0.1), 0.02);
  assert.equal(evidenceBudget(100000, 0.1), 0.1);
});

test("stop early when first source shows a short delay", () => {
  assert.equal(worthCorroborating(ans(true, 30)), false);
  assert.equal(worthCorroborating(ans(true, 150)), true);
  assert.equal(worthCorroborating(ans(false, 0)), true);
});

test("validateTrip rejects bad input", () => {
  assert.ok(validateTrip({ flight: "hello", from: "LHR", to: "JFK", date: "2026-11-01" }).errors.length);
  assert.ok(validateTrip({ flight: "BA1", from: "LHR", to: "LHR", date: "2026-11-01" }).errors.length);
  assert.ok(validateTrip({ flight: "BA1", from: "LHR", to: "JFK", date: "2999-01-01" }).errors.length);
  assert.equal(validateTrip({ flight: "ba 117", from: "lhr", to: "jfk", date: "2026-11-01" }).errors.length, 0);
});

test("agent end-to-end (simulated): weather excuse is rebutted, budget respected", async () => {
  const { trip } = validateTrip({ flight: "BA117", from: "LHR", to: "JFK", date: "2026-11-28" });
  const events = [];
  const r = await runClaim(trip, { provider: createSimulator("weather-excuse"), emit: (e) => events.push(e.type) });
  assert.equal(r.simulated, true);
  assert.equal(r.assessment.amount_display, "£260"); // long haul, 3-4h delay -> halved £520
  assert.equal(r.weather.verdict, "calm");
  assert.ok(r.spent <= r.budget);
  assert.match(r.claim, /SIMULATION/);
  assert.match(r.claim, /does not appear to be an extraordinary circumstance/);
  assert.ok(events.includes("consensus") && events.includes("done"));
});

test("agent (simulated): uncovered route spends nothing", async () => {
  const { trip } = validateTrip({ flight: "AA100", from: "JFK", to: "LAX", date: "2026-11-28" });
  const r = await runClaim(trip, { provider: createSimulator() });
  assert.equal(r.spent, 0);
  assert.equal(r.purchases.length, 0);
});

test("agent: a provider that fails after payment is skipped on the next run", async () => {
  const calls = [];
  const fake = {
    simulated: false,
    rankedMiners: async () => [1, 2, 3, 4].map((i) => ({ id: `m${i}`, name: `P${i}`, rank: i })),
    quote: async () => ({ price_usd: 0.01 }),
    buy: async (intent, params, key, id) => {
      calls.push(id);
      if (id === "m2") throw new Error("Telegraph request failed with 500: upstream error");
      return { answer: { result: { disrupted: true, status: "delayed", delay_minutes: 200, reason: "crew" }, field_status: { disrupted: "ok" }, signal_hash: "0x" + id }, receipt: null };
    },
    lookupSignal: async () => null,
  };
  const { trip } = validateTrip({ flight: "KL1001", from: "AMS", to: "LHR", date: "2026-11-28" });
  await runClaim(trip, { provider: fake });
  assert.ok(calls.includes("m2"));
  calls.length = 0;
  await runClaim(trip, { provider: fake });
  assert.ok(!calls.includes("m2"), `m2 should be skipped, calls: ${calls}`);
});

test("agent (simulated): on-time flight drafts no claim", async () => {
  const { trip } = validateTrip({ flight: "BA117", from: "LHR", to: "CDG", date: "2026-11-28" });
  const r = await runClaim(trip, { provider: createSimulator("on-time") });
  assert.equal(r.claim, null);
});

// Reported by an independent tester (2 Dec 2026): ChainSight answered every flight "on time" from route-level news,
// with no delay figure. That is "nothing reported", not a sighting, and must not count as a "not disrupted" vote.
test("route-level 'no reported issues' answers are inconclusive, not 'not disrupted'", async () => {
  const { classifyAnswer } = await import("../src/evidence.js");
  const chainsight = { result: { disrupted: false, delay_minutes: null, status: "On time", reason: "No reported weather, air traffic, or operational issues affecting the London Heathrow → New York JFK route for BA117 today." }, field_status: { disrupted: "ok" } };
  assert.equal(classifyAnswer(chainsight), "inconclusive");
  // Even without the telltale wording, a "no" with no delay figure is not a measurement.
  assert.equal(classifyAnswer(ans(false, null, "on time", "")), "inconclusive");
  // A provider that measured the delay still counts.
  assert.equal(classifyAnswer(ans(false, 5)), "no");
  const c = consensus([chainsight, ans(false, null, "Unknown", "")]);
  assert.equal(c.verdict, null);
});
