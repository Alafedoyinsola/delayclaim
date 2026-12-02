// The DelayClaim agent. One function, used by both the CLI and the web demo.
//
//   1. Validate input, and stop before spending if the route can't be covered.
//   2. Set an evidence budget from what the claim is worth (value of information).
//   3. Buy a first verified disruption report from the top-ranked provider.
//   4. If worth it, buy corroborating reports from other ranked providers in parallel -> consensus.
//   5. Decide compensation under EU261 / UK261.
//   6. If the cause is weather, buy independent weather data for both airports to test that excuse.
//   7. Draft the claim letter with every receipt attached.
//
// Every step is reported through `emit(event)` so the UI can show purchases live.

import { AIRPORTS } from "./airports.js";
import { assess } from "./compensation.js";
import { consensus, classifyAnswer, weatherVerdict, evidenceBudget, worthCorroborating, sendReadiness, WEATHER_EXCUSE } from "./evidence.js";
import { draftClaim } from "./claim.js";

export const TRAVEL_INTENT = "TRAVEL_DISRUPTION_GENERAL";
export const WEATHER_INTENT = "WEATHER_FORECAST_VERIFY_GENERAL";

// Providers that took payment and then failed are skipped for a while (per server process).
// Learned on the live network: some providers fail upstream on every call but still get paid.
const FAILURE_COOLDOWN_MS = 6 * 3600_000;
const failedProviders = new Map(); // `${intent}:${minerId}` -> skip until (ms)

/** Persist the cooldown list between runs (the CLI loads and saves it in evidence/cooldowns.json). */
export function loadCooldowns(entries = {}) { for (const [k, until] of Object.entries(entries)) if (until > Date.now()) failedProviders.set(k, until); }
export function exportCooldowns() { return Object.fromEntries([...failedProviders].filter(([, until]) => until > Date.now())); }

export function validateTrip(input) {
  const errors = [];
  const trip = {
    flight: String(input.flight || "").toUpperCase().replace(/\s+/g, ""),
    from: String(input.from || "").toUpperCase().trim(),
    to: String(input.to || "").toUpperCase().trim(),
    date: String(input.date || "").trim(),
    passenger: input.name ? String(input.name).slice(0, 100) : undefined,
    airline: input.airline ? String(input.airline).slice(0, 100) : undefined,
    booking: input.booking ? String(input.booking).slice(0, 20) : undefined,
    euUkCarrier: Boolean(input.euCarrier),
    distanceKmOverride: input.km ? Number(input.km) : undefined,
  };
  if (!/^[A-Z0-9]{2}\d{1,4}[A-Z]?$/.test(trip.flight)) errors.push(`"${input.flight ?? ""}" is not a flight number (e.g. BA117).`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trip.date) || isNaN(Date.parse(trip.date))) errors.push("Date must be YYYY-MM-DD.");
  else if (new Date(trip.date) > new Date()) errors.push("That date is in the future. You can only claim for a flight that has happened.");
  else if (Date.now() - new Date(trip.date) > 6 * 365 * 864e5) errors.push("That flight is more than 6 years old, past the longest claim limit.");
  if (trip.from === trip.to) errors.push("Origin and destination are the same.");
  for (const code of [trip.from, trip.to]) {
    if (!/^[A-Z]{3}$/.test(code)) errors.push(`"${code}" is not a 3-letter airport code.`);
    else if (!AIRPORTS[code] && trip.distanceKmOverride == null) errors.push(`Airport ${code} is not in the built-in table. Add a distance in km.`);
  }
  if (trip.distanceKmOverride != null && !(trip.distanceKmOverride > 0 && trip.distanceKmOverride < 20000)) errors.push("Distance must be between 1 and 20000 km.");
  return { trip, errors };
}

/**
 * @param {object} trip      validated trip (see validateTrip)
 * @param {object} opts      { provider, privateKey, emit, maxSpendUsd, sources }
 */
export async function runClaim(trip, { provider, privateKey, emit = () => {}, maxSpendUsd = 0.1, sources = 4 }) {
  const purchases = [];
  let spent = 0;
  const simulated = Boolean(provider.simulated);

  // ---- 1. Is there anything to win? Check before spending a cent. ----
  const ceiling = assess(trip, { disrupted: true, status: "cancelled" });
  emit({ type: "step", step: "scope", text: `${trip.flight} ${trip.from} → ${trip.to} on ${trip.date}` });
  if (!ceiling.eligible) {
    emit({ type: "decision", text: `${ceiling.explanation} Nothing bought.` });
    return { trip, simulated, spent, purchases, assessment: ceiling, claim: null };
  }

  // ---- 2. Value-of-information budget ----
  const budget = evidenceBudget(ceiling.amount, maxSpendUsd);
  emit({
    type: "budget",
    stake: ceiling.amount_display,
    budget,
    text: `Up to ${ceiling.amount_display} at stake under ${ceiling.law}. Evidence budget: $${budget.toFixed(2)}.`,
  });

  const params = { route_or_flight: `${trip.flight} ${trip.from}-${trip.to} on ${trip.date}` };

  // Buys one answer, records it, and never exceeds the budget.
  async function purchase(intent, p, miner, label) {
    const coolKey = `${intent}:${miner?.id}`;
    if (!simulated && miner?.id && (failedProviders.get(coolKey) ?? 0) > Date.now()) {
      emit({ type: "skip", intent, provider: miner.name, text: `${miner.name} failed after payment recently: skipped to save money.` });
      return null;
    }
    const q = await provider.quote(intent, p, miner?.id).catch(() => null);
    if (!q) {
      emit({ type: "skip", intent, provider: miner?.name, text: `${miner?.name ?? "Provider"} unavailable: skipped, nothing paid.` });
      return null;
    }
    if (spent + q.price_usd > budget + 1e-9) {
      emit({ type: "skip", intent, provider: miner?.name, text: `Would exceed the $${budget.toFixed(2)} budget: not bought.` });
      return null;
    }
    spent += q.price_usd; // reserve before paying so parallel buys can't overspend
    const id = `${intent}:${miner?.id ?? "routed"}:${purchases.length}`;
    emit({ type: "buying", id, intent, label, provider: miner?.name ?? "top-ranked provider", rank: miner?.rank, price: q.price_usd });
    try {
      const { answer, receipt } = await provider.buy(intent, p, privateKey, miner?.id);
      const record = {
        id, intent, label, params: p, simulated,
        provider: answer.miner_name ?? miner?.name ?? answer.miner_id,
        miner_id: answer.miner_id, rank: miner?.rank ?? null, score: miner?.score ?? null,
        price: receipt?.amount_uusdc ? Number(receipt.amount_uusdc) / 1e6 : answer.cost_usd ?? q.price_usd,
        result: answer.result, field_status: answer.field_status,
        signal_hash: answer.signal_hash, receipt,
        vote: intent.startsWith("TRAVEL") ? classifyAnswer({ result: answer.result, field_status: answer.field_status }) : null,
      };
      purchases.push(record);
      emit({ type: "bought", ...record });
      return record;
    } catch (e) {
      if (/failed with 402/.test(e.message)) {
        // The payment itself was refused (e.g. empty wallet): nothing was paid, and every other
        // provider would refuse it too, so release the reservation and stop the whole run.
        spent -= q.price_usd;
        emit({ type: "failed", id, intent, provider: miner?.name, text: "Payment refused: nothing was paid." });
        throw new Error("Payment refused by Telegraph. Is the wallet funded with Base Sepolia test USDC? Nothing was paid.");
      }
      // On Base Sepolia a settled-but-failed request is not auto-refunded; keep the reservation (honest accounting).
      // Remember the failure so this provider is skipped for a while instead of charging us again.
      if (!simulated && miner?.id) failedProviders.set(coolKey, Date.now() + FAILURE_COOLDOWN_MS);
      emit({ type: "failed", id, intent, provider: miner?.name, miner_id: miner?.id, price: q.price_usd, paid: true, simulated, text: e.message.slice(0, 200) });
      return null;
    }
  }

  // ---- 3. First opinion ----
  emit({ type: "step", step: "evidence", text: "Finding ranked flight-disruption providers…" });
  const ranked = await provider.rankedMiners(TRAVEL_INTENT);
  emit({ type: "providers", intent: TRAVEL_INTENT, count: ranked.length, top: ranked.slice(0, 6) });

  const answers = [];
  let cursor = 0;
  while (!answers.length && cursor < ranked.length && cursor < 6) {
    const r = await purchase(TRAVEL_INTENT, params, ranked[cursor++], "First opinion");
    if (r) answers.push(r);
  }
  if (!answers.length) throw new Error("No flight-disruption provider could be reached. Nothing was claimed.");

  // ---- 4. Corroborate, if it could change the outcome ----
  if (worthCorroborating(answers[0])) {
    emit({ type: "step", step: "corroborate", text: `Asking ${sources - 1} more independent providers in parallel…` });
    while (answers.length < sources && cursor < ranked.length) {
      const batch = ranked.slice(cursor, cursor + (sources - answers.length));
      cursor += batch.length;
      const got = await Promise.all(batch.map((m) => purchase(TRAVEL_INTENT, params, m, "Corroboration")));
      answers.push(...got.filter(Boolean));
      if (spent + 0.01 > budget) break;
    }
  } else {
    emit({ type: "decision", text: `First source shows only ${answers[0].result.delay_minutes} min delay, far below 3 hours. More evidence can't change the outcome, so the agent stops spending.` });
  }

  const c = consensus(answers.map((a) => ({ provider: a.provider, result: a.result, field_status: a.field_status })));
  emit({ type: "consensus", ...c });
  if (!c.verdict) {
    // Mission 15 test: missing evidence. Say so plainly and stop; never guess a verdict.
    const spentNow = Math.round(spent * 100) / 100;
    emit({ type: "decision", text: `Missing evidence: none of the ${purchases.length} answers could actually see this flight's status. No claim drafted. Spent $${spentNow.toFixed(2)}.` });
    const readiness = sendReadiness(c, null, simulated);
    emit({ type: "readiness", ...readiness });
    emit({ type: "done", spent: spentNow, budget, purchases: purchases.length, simulated });
    return { trip, simulated, budget, spent: spentNow, purchases, consensus: c, assessment: null, readiness, claim: null };
  }

  // ---- 5. What is the passenger owed? ----
  const assessment = assess(trip, c.verdict);
  if (assessment.decision === "no_disruption" && c.sources < 2) {
    // One provider saying "fine" is not proof either way: report it as missing evidence, not as a verdict.
    assessment.explanation = "Missing evidence: only one provider could see this flight. It reported no disruption, but one source can't settle it either way.";
  }
  emit({ type: "assessment", ...assessment });

  // ---- 6. Test a weather excuse with independent weather data ----
  let weather = null;
  if (assessment.eligible && c.verdict.reason && WEATHER_EXCUSE.test(c.verdict.reason)) {
    emit({ type: "step", step: "weather", text: `Cause given: "${c.verdict.reason}". Buying independent weather data to test that excuse…` });
    const airports = [trip.from, trip.to].filter((code) => AIRPORTS[code]);
    const wxMiners = await provider.rankedMiners(WEATHER_INTENT).catch(() => []);
    const obs = await Promise.all(
      airports.map(async (code, i) => {
        const location = `${AIRPORTS[code].name} airport (${code})`;
        const r = await purchase(WEATHER_INTENT, { location, date: trip.date }, wxMiners[i] ?? wxMiners[0], `Weather at ${code}`);
        return r ? { location: code, result: r.result } : null;
      })
    );
    weather = weatherVerdict(obs.filter(Boolean));
    emit({ type: "weather", ...weather });
  }

  // ---- 7. Draft the claim ----
  // ---- 8. Is it strong enough to send? (sending itself always needs the passenger's approval) ----
  const readiness = sendReadiness(c, assessment, simulated);
  let claim = null;
  if (assessment.eligible) {
    claim = draftClaim({ trip, consensus: c, assessment, weather, purchases, simulated, readiness });
    emit({ type: "claim", markdown: claim, amount: assessment.amount_display });
  }
  emit({ type: "readiness", ...readiness });
  const result = { trip, simulated, budget, spent: Math.round(spent * 100) / 100, purchases, consensus: c, assessment, weather, readiness, claim };
  emit({ type: "done", spent: result.spent, budget, purchases: purchases.length, simulated });
  return result;
}
