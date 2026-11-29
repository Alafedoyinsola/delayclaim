import { test } from "node:test";
import assert from "node:assert/strict";
import { watchFlight } from "../src/watch.js";
import { validateTrip } from "../src/agent.js";
import { createSimulator } from "../src/simulate.js";

const trip = validateTrip({ flight: "BA117", from: "LHR", to: "JFK", date: "2026-11-28" }).trip;

test("watch: delay builds, crosses 180 min on check 4, then full claim runs", async () => {
  const events = [];
  const r = await watchFlight(trip, { provider: createSimulator("delay-builds"), intervalMs: 1, maxChecks: 6, emit: (e) => events.push(e) });
  assert.equal(r.triggered, true);
  assert.equal(r.checks.length, 4);
  assert.equal(r.watchSpent, 0.04);
  assert.ok(r.claim, "claim drafted");
  assert.ok(events.some((e) => e.type === "watch-trigger"));
  assert.ok(events.some((e) => e.type === "consensus"));
});

test("watch: never crosses -> stops at max checks, no claim", async () => {
  const r = await watchFlight(trip, { provider: createSimulator("on-time"), intervalMs: 1, maxChecks: 3 });
  assert.equal(r.triggered, false);
  assert.equal(r.checks.length, 3);
  assert.equal(r.claim, null);
});

test("watch: uncovered route spends nothing", async () => {
  const t = validateTrip({ flight: "AA100", from: "JFK", to: "LAX", date: "2026-11-28" }).trip;
  const r = await watchFlight(t, { provider: createSimulator("delay-builds"), intervalMs: 1 });
  assert.equal(r.watchSpent, 0);
  assert.equal(r.checks.length, 0);
});

test("watch: inconclusive provider is rotated out", async () => {
  const seen = [];
  const fake = {
    simulated: false,
    rankedMiners: async () => [{ id: "a", name: "A" }, { id: "b", name: "B" }],
    quote: async () => ({ price_usd: 0.01 }),
    buy: async (_i, _p, _k, id) => {
      seen.push(id);
      const result = id === "a"
        ? { disrupted: false, status: "ok", reason: "cannot be confirmed from live data" }
        : { disrupted: true, status: "delayed", delay_minutes: 60 };
      return { answer: { result, field_status: { disrupted: "ok" } }, receipt: null };
    },
  };
  await watchFlight(trip, { provider: fake, intervalMs: 1, maxChecks: 3 });
  assert.deepEqual(seen, ["a", "b", "b"]);
});

test("watch: abort signal stops further checks", async () => {
  const ac = new AbortController();
  const r = await watchFlight(trip, {
    provider: createSimulator("on-time"), intervalMs: 50, maxChecks: 10, signal: ac.signal,
    emit: (e) => { if (e.type === "watch-check" && e.n === 2) ac.abort(); },
  });
  assert.equal(r.checks.length, 2);
});
