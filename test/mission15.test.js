// The failure cases the Mission 15 brief (telegraphprotocol/bounties #203) asks entrants to demonstrate.
import { test } from "node:test";
import assert from "node:assert/strict";
import { runClaim, validateTrip } from "../src/agent.js";
import { createSimulator } from "../src/simulate.js";
import { sendReadiness, authorizeSend } from "../src/evidence.js";

const trip = validateTrip({ flight: "BA117", from: "LHR", to: "JFK", date: "2026-11-28" }).trip;

test("missing evidence: no provider can see the flight -> no verdict, no claim, spend reported", async () => {
  const events = [];
  const r = await runClaim(trip, { provider: createSimulator("missing-evidence"), emit: (e) => events.push(e) });
  assert.equal(r.consensus.verdict, null);
  assert.equal(r.claim, null);
  assert.equal(r.readiness.ready, false);
  assert.ok(r.readiness.blockers.some((b) => b.startsWith("Missing evidence")));
  assert.ok(events.some((e) => e.type === "decision" && /Missing evidence/.test(e.text)));
  assert.ok(r.spent > 0 && r.spent <= r.budget);
});

test("cancelled flight with weak evidence: claim is drafted but marked not ready, and sending is blocked", async () => {
  const r = await runClaim(trip, { provider: createSimulator("cancelled-weak") });
  assert.equal(r.assessment.decision, "cancelled");
  assert.equal(r.consensus.agreeing, 1);
  assert.equal(r.readiness.ready, false);
  assert.match(r.claim, /DRAFT, NOT READY TO SEND/);
  assert.ok(r.readiness.confirmations.some((c) => c.includes("14 days")));
  const decision = authorizeSend(r.readiness, "approve", r.readiness.confirmations);
  assert.equal(decision.status, "blocked");
  assert.equal(decision.sent, false);
});

test("simulated claims can never be sent, even when the evidence is strong", async () => {
  const r = await runClaim(trip, { provider: createSimulator("weather-excuse") });
  assert.equal(r.consensus.strength, "strong");
  assert.equal(r.readiness.ready, false);
  assert.ok(r.readiness.blockers.some((b) => /simulated/i.test(b)));
});

test("rejected authorization: nothing is sent and the rejection is recorded", () => {
  const ready = { ready: true, blockers: [], confirmations: ["I was booked on this flight and checked in on time."] };
  const d = authorizeSend(ready, "reject");
  assert.equal(d.status, "rejected");
  assert.equal(d.sent, false);
  assert.ok(d.at);
});

test("approval needs every confirmation ticked", () => {
  const ready = { ready: true, blockers: [], confirmations: ["A", "B"] };
  assert.equal(authorizeSend(ready, "approve", ["A"]).status, "blocked");
  const ok = authorizeSend(ready, "approve", ["A", "B"]);
  assert.equal(ok.status, "approved");
  assert.equal(ok.sent, false); // DelayClaim never sends itself; the passenger's own email app does
});

test("readiness: two agreeing real sources and an eligible claim are ready", () => {
  const c = { verdict: { disrupted: true }, agreeing: 3, strength: "strong" };
  const r = sendReadiness(c, { eligible: true, decision: "delayed" }, false);
  assert.equal(r.ready, true);
  assert.equal(r.blockers.length, 0);
});
