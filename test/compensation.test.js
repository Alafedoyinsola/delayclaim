import { test } from "node:test";
import assert from "node:assert/strict";
import { assess, distanceKm } from "../src/compensation.js";

const delayed = (min, reason = "technical fault") => ({ disrupted: true, status: "delayed", delay_minutes: min, reason });

test("distance LHR-JFK is long haul (~5540 km)", () => {
  const km = distanceKm("LHR", "JFK");
  assert.ok(km > 5400 && km < 5700, `got ${km}`);
});

test("short EU flight delayed 3h+ earns €250", () => {
  const r = assess({ from: "AMS", to: "CDG" }, delayed(200));
  assert.equal(r.eligible, true);
  assert.equal(r.amount_display, "€250");
});

test("UK departure uses UK261 in GBP", () => {
  const r = assess({ from: "LHR", to: "JFK" }, delayed(300));
  assert.equal(r.regime, "UK");
  assert.equal(r.amount_display, "£520");
});

test("long haul 3-4h delay is halved", () => {
  const r = assess({ from: "CDG", to: "JFK" }, delayed(200));
  assert.equal(r.amount, 300);
});

test("delay under 3h is not eligible", () => {
  const r = assess({ from: "AMS", to: "CDG" }, delayed(150));
  assert.equal(r.eligible, false);
  assert.equal(r.decision, "delay_too_short");
});

test("inbound flight on non-EU airline is not covered", () => {
  const r = assess({ from: "JFK", to: "LHR", euUkCarrier: false }, delayed(300));
  assert.equal(r.decision, "not_covered");
});

test("inbound flight on EU/UK airline is covered", () => {
  const r = assess({ from: "LOS", to: "LHR", euUkCarrier: true }, delayed(300));
  assert.equal(r.eligible, true);
  assert.equal(r.regime, "UK");
});

test("weather cause adds an extraordinary-circumstances caveat", () => {
  const r = assess({ from: "AMS", to: "CDG" }, delayed(240, "severe weather"));
  assert.ok(r.caveats.some((c) => c.includes("extraordinary")));
});

test("cancellation is eligible with notice caveat", () => {
  const r = assess({ from: "MAD", to: "FRA" }, { disrupted: true, status: "cancelled", delay_minutes: 0 });
  assert.equal(r.eligible, true);
  assert.ok(r.caveats.some((c) => c.includes("14 days")));
});
