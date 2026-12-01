import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, rmSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { signalHashOf, rowsFromResult, appendToLedger, readLedger } from "../src/ledger.js";

test("signal hash re-derivation matches a real Telegraph record (fixture from the live node)", () => {
  const s = JSON.parse(readFileSync(new URL("./fixtures/signal-chainsight.json", import.meta.url), "utf8"));
  assert.equal(signalHashOf(s.payload), s.signal_hash);
});

test("a tampered payload no longer matches its signal hash", () => {
  const s = JSON.parse(readFileSync(new URL("./fixtures/signal-chainsight.json", import.meta.url), "utf8"));
  const tampered = { ...s.payload, miner_slug: "someone-else" };
  assert.notEqual(signalHashOf(tampered), s.signal_hash);
});

test("simulated runs are never written to the ledger", () => {
  assert.deepEqual(rowsFromResult({ simulated: true, purchases: [{ signal_hash: "0x1" }] }), []);
});

test("ledger appends live receipts once and skips duplicates", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "ledger-"));
  const file = path.join(dir, "receipts.json").replace(/\\/g, "/");
  const result = { simulated: false, trip: { flight: "BA117", from: "LHR", to: "JFK", date: "2026-11-28" },
    purchases: [{ signal_hash: "0xaa", intent: "TRAVEL_DISRUPTION_GENERAL", provider: "P", price: 0.01, label: "First opinion", receipt: { receipt_hash: "0xr" } }] };
  assert.equal(appendToLedger(rowsFromResult(result), { wallet: "0xW", node: "n" }, file), 1);
  assert.equal(appendToLedger(rowsFromResult(result), { wallet: "0xW", node: "n" }, file), 0);
  assert.equal(readLedger(file).receipts.length, 1);
  rmSync(dir, { recursive: true, force: true });
});
