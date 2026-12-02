// Pure evidence logic: no network calls, so every rule here is unit-tested.

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
};

export const WEATHER_EXCUSE = /weather|storm|snow|fog|wind|thunder|ice|icing|de-?icing|visibility|hurricane|typhoon|rain/i;

// Learned from real testnet answers: many providers only see live feeds. When they say "not disrupted"
// but admit they can't see the airline's data or the requested date, that is absence of evidence, not
// evidence of absence. Such answers abstain instead of voting.
const LIMITATION = /cannot be confirmed|can't be confirmed|could not be confirmed|would not show|no free public feed|not covered by|outside the .*feed|not airborne right now|not in the air at this moment|unable to (verify|confirm)|no data (is )?available|not reported here/i;

// "Nothing was reported" is not the same as "we saw it land on time". Testnet providers often answer from
// route-level news ("no reported issues affecting the LHR → JFK route today") without seeing the flight.
const ABSENCE = /\bno (known|reported)\b|operating normally/i;

/** "yes" | "no" | "inconclusive" | "unusable" for one provider's answer. */
export function classifyAnswer(a) {
  if (a.field_status?.disrupted !== "ok" || typeof a.result?.disrupted !== "boolean") return "unusable";
  if (a.result.disrupted) return "yes";
  const text = `${a.result.status ?? ""} ${a.result.reason ?? ""}`;
  if (LIMITATION.test(text) || ABSENCE.test(text)) return "inconclusive";
  // A "not disrupted" vote only counts if the provider actually measured the delay.
  const delay = a.result.delay_minutes;
  if (delay === null || delay === undefined || delay === "" || !Number.isFinite(Number(delay))) return "inconclusive";
  return "no";
}

/**
 * Combine several providers' answers about one flight into a single verdict.
 * @param {Array<{provider:string, result:object, field_status:object}>} answers
 */
export function consensus(answers) {
  const votes = answers.map(classifyAnswer);
  const inconclusive = votes.filter((v) => v === "inconclusive").length;
  const valid = answers.filter((_, i) => votes[i] === "yes" || votes[i] === "no");
  if (valid.length === 0) {
    return {
      verdict: null, strength: "none", sources: 0, agreeing: 0, inconclusive, votes,
      explanation: inconclusive
        ? `${inconclusive} provider(s) answered, but none could actually see this flight's status. No verdict.`
        : "No provider returned a usable verdict.",
    };
  }

  const yes = valid.filter((a) => a.result.disrupted);
  const no = valid.filter((a) => !a.result.disrupted);
  // Ties go to "not disrupted": we only claim when the evidence leans our way.
  const majority = yes.length > no.length ? yes : no;
  const disrupted = majority === yes;
  const agreement = majority.length / valid.length;

  const delays = majority.map((a) => Number(a.result.delay_minutes)).filter((n) => Number.isFinite(n) && n >= 0);
  const delay = delays.length ? median(delays) : null;
  const spread = delays.length > 1 ? Math.max(...delays) - Math.min(...delays) : 0;
  const cancelled = majority.filter((a) => /cancel/i.test(a.result.status || "")).length > majority.length / 2;

  const reasons = majority.map((a) => (a.result.reason || "").trim()).filter(Boolean);
  const counts = reasons.reduce((m, r) => m.set(r.toLowerCase(), (m.get(r.toLowerCase()) || 0) + 1), new Map());
  const reason = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  let strength = "weak";
  if (valid.length >= 3 && agreement >= 0.75 && spread <= 60) strength = "strong";
  else if (valid.length >= 2 && agreement >= 0.66) strength = "moderate";

  const notes = [];
  if (spread > 60) notes.push(`Providers disagree on the delay by ${spread} min; using the median.`);
  if (no.length && yes.length) notes.push(`${Math.min(yes.length, no.length)} of ${valid.length} sources dissented.`);
  if (inconclusive) notes.push(`${inconclusive} answer(s) were inconclusive: the provider said it could not see this flight's real status.`);
  const unusable = votes.filter((v) => v === "unusable").length;
  if (unusable) notes.push(`${unusable} answer(s) were unusable and ignored.`);

  return {
    verdict: { disrupted, status: cancelled ? "cancelled" : disrupted ? "delayed" : "on time", delay_minutes: delay ?? 0, reason },
    strength,
    votes,
    inconclusive,
    sources: valid.length,
    agreeing: majority.length,
    agreement: Math.round(agreement * 100),
    delay_spread_minutes: spread,
    notes,
    explanation: `${majority.length} of ${valid.length} independent providers agree: ${
      cancelled ? "cancelled" : disrupted ? `delayed ${delay ?? "?"} min` : "not disrupted"
    }.`,
  };
}

const SEVERE = /storm|thunder|snow|blizzard|sleet|freezing|ice|hail|fog|hurricane|typhoon|gale|heavy/i;

/** Was the weather at these airports bad enough to back an "extraordinary circumstances" excuse? */
export function weatherVerdict(observations) {
  const valid = observations.filter((o) => o.result && (o.result.condition || o.result.precipitation_mm != null));
  if (!valid.length) return { verdict: "unknown", explanation: "No usable weather observation was returned." };
  const severe = valid.filter((o) => SEVERE.test(o.result.condition || "") || Number(o.result.precipitation_mm) >= 20);
  const lines = valid.map(
    (o) => `${o.location}: ${o.result.condition ?? "n/a"}, ${o.result.precipitation_mm ?? "?"} mm precipitation`
  );
  if (severe.length) {
    return { verdict: "severe", lines, explanation: "Independent weather data shows severe conditions, which supports the airline's excuse." };
  }
  return {
    verdict: "calm",
    lines,
    explanation: "Independent weather data shows no severe conditions at the airports checked, which contradicts a weather excuse.",
  };
}

/**
 * Is a drafted claim strong enough to send? Sending is an irreversible, outward action, so it needs
 * corroborated evidence and real (not simulated) data. Returns blockers (must be fixed) and
 * confirmations (facts only the passenger can confirm before authorizing).
 */
export function sendReadiness(c, assessment, simulated) {
  const blockers = [];
  const confirmations = [];
  if (!assessment?.eligible) blockers.push("No eligible claim was found.");
  if (!c?.verdict) blockers.push("Missing evidence: no provider could confirm this flight's status.");
  else if (c.agreeing < 2) blockers.push(`Only ${c.agreeing} usable source agrees. At least 2 independent providers must agree before a claim is sent.`);
  else if (c.strength === "weak") blockers.push("Evidence is weak: providers disagree too much to send this claim.");
  if (simulated) blockers.push("This is simulated data. Simulated claims can never be sent.");
  if (assessment?.decision === "cancelled") confirmations.push("I was told about the cancellation less than 14 days before departure, and was not offered a close re-route.");
  confirmations.push("I was booked on this flight and checked in on time.");
  return { ready: blockers.length === 0, blockers, confirmations };
}

/**
 * Record the passenger's decision. Nothing is ever sent without an explicit "approve", and approval is
 * refused while blockers remain or a confirmation is unticked.
 * @param {object} readiness   from sendReadiness()
 * @param {"approve"|"reject"} decision
 * @param {string[]} confirmed  the confirmations the passenger ticked
 */
export function authorizeSend(readiness, decision, confirmed = [], at = new Date().toISOString()) {
  if (decision !== "approve") return { status: "rejected", sent: false, at, reason: "The passenger did not authorize sending. Nothing was sent." };
  if (!readiness.ready) return { status: "blocked", sent: false, at, reason: readiness.blockers.join(" ") };
  const missing = readiness.confirmations.filter((x) => !confirmed.includes(x));
  if (missing.length) return { status: "blocked", sent: false, at, reason: `Not confirmed: ${missing.join(" ")}` };
  return { status: "approved", sent: false, at, reason: "Authorized by the passenger. DelayClaim hands the letter to the passenger's own email app; it never sends on their behalf." };
}

/**
 * Value-of-information budget: spend at most ~0.02% of what the claim is worth on proof,
 * never less than enough for two sources, never more than the hard cap.
 */
export function evidenceBudget(claimValue, hardCapUsd) {
  const raw = claimValue * 0.0002;
  return Math.round(Math.min(hardCapUsd, Math.max(0.02, raw)) * 100) / 100;
}

/** Early stop: if the first source shows the flight was far from the 3-hour threshold, more proof is wasted money. */
export function worthCorroborating(first) {
  if (!first || first.field_status?.disrupted !== "ok") return true; // unusable answer: try another source
  const r = first.result;
  if (/cancel/i.test(r.status || "")) return true;
  if (!r.disrupted) return true; // one "on time" answer could be wrong; worth a second opinion
  return Number(r.delay_minutes ?? 0) >= 90;
}
