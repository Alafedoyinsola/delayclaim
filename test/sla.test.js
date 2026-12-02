// Use case #44 (Statseeker: Network Service Assurance & Contract Intelligence).
import { test } from "node:test";
import assert from "node:assert/strict";
import { CASES } from "../src/sla/cases.js";
import { parseTelemetry, assessCredit } from "../src/sla/rules.js";
import { runSlaClaim, classifySlaAnswer, checkContractReading, slaReadiness } from "../src/sla/agent.js";
import { createSimulator } from "../src/simulate.js";

for (const c of CASES) {
  test(`rules: ${c.title}`, () => {
    const t = parseTelemetry(c.telemetry, Date.parse(c.period.start), Date.parse(c.period.end));
    const r = assessCredit(c.contract, c.period, t, c.as_of);
    assert.equal(r.decision, c.expected.decision);
    if (c.expected.credit !== undefined) assert.equal(r.credit, c.expected.credit);
    assert.equal(r.credit_pct, c.expected.credit_pct);
    assert.ok(r.reasons.length > 0);
  });
}

test("outage inside maintenance announced too late still counts", () => {
  const c = CASES.find((x) => x.id === "late-notice-maintenance");
  const t = parseTelemetry(c.telemetry, Date.parse(c.period.start), Date.parse(c.period.end));
  const r = assessCredit(c.contract, c.period, t, c.as_of);
  assert.equal(r.excluded_minutes, 0);
  assert.ok(r.reasons.some((x) => /announced only 6 h ahead/.test(x)));
});

test("answer classification", () => {
  assert.equal(classifySlaAnswer({ result: { compliant: false }, field_status: { compliant: "ok" } }), "confirms");
  assert.equal(classifySlaAnswer({ result: { compliant: true }, field_status: { compliant: "ok" } }), "contradicts");
  assert.equal(classifySlaAnswer({ result: { compliant: null, note: "No public data for this circuit" }, field_status: { compliant: "missing" } }), "inconclusive");
  assert.equal(classifySlaAnswer({ result: {}, field_status: {} }), "unusable");
});

test("contract reading cross-check", () => {
  const c = CASES[0];
  const good = checkContractReading({ obligations: ["Provider guarantees 99.9% availability", "credit of 25% below 99.5%", "maintenance notified 48 hours ahead"] }, c.contract);
  assert.equal(good.verdict, "agrees");
  assert.equal(checkContractReading({ summary: "nothing relevant" }, c.contract).verdict, "unclear");
});

test("readiness needs independent confirmation and real telemetry", () => {
  const valid = { decision: "valid" };
  assert.equal(slaReadiness(valid, ["confirms", "confirms"], false).ready, true);
  assert.equal(slaReadiness(valid, ["inconclusive"], false).ready, false);
  assert.equal(slaReadiness(valid, ["confirms", "contradicts"], false).ready, false);
  assert.equal(slaReadiness(valid, ["confirms", "confirms"], true).ready, false);
});

test("agent (simulated): valid case buys evidence within budget and drafts a labelled request", async () => {
  const events = [];
  const r = await runSlaClaim(CASES[0], { provider: createSimulator(), emit: (e) => events.push(e.type) });
  assert.equal(r.assessment.decision, "valid");
  assert.equal(r.tally.confirms, 2);
  assert.equal(r.contractCheck.verdict, "agrees");
  assert.ok(r.spent > 0 && r.spent <= r.budget);
  assert.equal(r.readiness.ready, false); // simulated monitoring can never be sent
  assert.match(r.claim, /SIMULATED MONITORING DATA/);
  assert.match(r.claim, /USD 1200/);
  assert.ok(events.includes("sla-assessment") && events.includes("readiness"));
});

test("agent (simulated): invalid case spends nothing and drafts nothing", async () => {
  const r = await runSlaClaim(CASES.find((c) => c.id === "invalid-announced-maintenance"), { provider: createSimulator() });
  assert.equal(r.spent, 0);
  assert.equal(r.purchases.length, 0);
  assert.equal(r.claim, null);
});
