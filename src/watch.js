// Flight-watch mode: Mission 15's "the moment a delay crosses the compensation threshold".
//
// Watching is cheap, investigating is thorough:
//   - every interval, buy ONE status check ($0.01) from the best provider that gives usable answers
//   - providers that answer "can't see it" are dropped from the watch rotation
//   - the moment a check shows a cancellation or a delay at or past the threshold,
//     hand over to the full agent (multi-source consensus, weather check, claim letter)
// A hard cap on the number of checks bounds the cost of watching.

import { assess } from "./compensation.js";
import { classifyAnswer } from "./evidence.js";
import { runClaim, TRAVEL_INTENT } from "./agent.js";

const sleep = (ms, signal) =>
  new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => { clearTimeout(t); resolve(); }, { once: true });
  });

/**
 * @param {object} trip   validated trip
 * @param {object} opts   { provider, privateKey, emit, intervalMs, maxChecks, thresholdMinutes, signal }
 */
export async function watchFlight(trip, { provider, privateKey, emit = () => {}, intervalMs = 10 * 60_000, maxChecks = 6, thresholdMinutes = 180, signal } = {}) {
  // Same scope check as the agent: never spend on a route that can't be compensated.
  const ceiling = assess(trip, { disrupted: true, status: "cancelled" });
  if (!ceiling.eligible) {
    emit({ type: "decision", text: `${ceiling.explanation} Not watching: nothing to win.` });
    return { triggered: false, checks: [], watchSpent: 0, claim: null, assessment: ceiling };
  }

  const params = { route_or_flight: `${trip.flight} ${trip.from}-${trip.to} on ${trip.date}` };
  const ranked = await provider.rankedMiners(TRAVEL_INTENT);
  const benched = new Set(); // providers that couldn't see the flight
  const checks = [];
  let watchSpent = 0;

  emit({
    type: "watch-start",
    maxChecks, thresholdMinutes, intervalMs, stake: ceiling.amount_display,
    text: `Watching ${trip.flight} every ${Math.round(intervalMs / 1000)}s, up to ${maxChecks} checks ($0.01 each). Investigates as soon as the delay reaches ${thresholdMinutes} min.`,
  });

  for (let n = 1; n <= maxChecks && !signal?.aborted; n++) {
    const miner = ranked.find((m) => !benched.has(m.id));
    if (!miner) {
      emit({ type: "watch-end", reason: "no_provider", text: "No provider could see this flight. Stopped watching; nothing more spent." });
      break;
    }

    let check = { n, at: new Date().toISOString(), provider: miner.name, rank: miner.rank };
    try {
      const q = await provider.quote(TRAVEL_INTENT, params, miner.id);
      if (!q) {
        benched.add(miner.id);
        check = { ...check, vote: "unavailable" };
      } else {
        const { answer, receipt } = await provider.buy(TRAVEL_INTENT, params, privateKey, miner.id);
        watchSpent += receipt?.amount_uusdc ? Number(receipt.amount_uusdc) / 1e6 : answer.cost_usd ?? q.price_usd;
        const vote = classifyAnswer({ result: answer.result, field_status: answer.field_status });
        if (vote === "inconclusive" || vote === "unusable") benched.add(miner.id);
        const r = answer.result || {};
        check = {
          ...check, vote, status: r.status ?? null, delay_minutes: Number(r.delay_minutes) || 0, reason: r.reason ?? null,
          signal_hash: answer.signal_hash, receipt_hash: receipt?.receipt_hash ?? null, price: q.price_usd, simulated: !!provider.simulated,
        };
      }
    } catch (e) {
      if (/failed with 402/.test(e.message)) {
        emit({ type: "error", text: "Payment refused by Telegraph. Is the wallet funded? Nothing was paid." });
        return { triggered: false, checks, watchSpent, claim: null };
      }
      benched.add(miner.id);
      check = { ...check, vote: "failed", error: e.message.slice(0, 160) };
    }
    checks.push(check);

    const cancelled = /cancel/i.test(check.status || "");
    const crossed = check.vote === "yes" && (cancelled || check.delay_minutes >= thresholdMinutes);
    emit({ type: "watch-check", ...check, thresholdMinutes, crossed, watchSpent: round(watchSpent) });

    if (crossed) {
      emit({
        type: "watch-trigger",
        text: cancelled
          ? `Check ${n}: flight reported cancelled. Starting the full investigation.`
          : `Check ${n}: delay reached ${check.delay_minutes} min (threshold ${thresholdMinutes}). Starting the full investigation.`,
      });
      const result = await runClaim(trip, { provider, privateKey, emit });
      return { ...result, triggered: true, checks, watchSpent: round(watchSpent) };
    }

    if (n < maxChecks) await sleep(intervalMs, signal);
  }

  if (!signal?.aborted && checks.length >= maxChecks) {
    emit({ type: "watch-end", reason: "max_checks", text: `Delay never reached ${thresholdMinutes} min in ${maxChecks} checks. Stopped watching after $${round(watchSpent).toFixed(2)}.` });
  }
  return { triggered: false, checks, watchSpent: round(watchSpent), claim: null };
}

const round = (x) => Math.round(x * 100) / 100;
