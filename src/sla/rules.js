// Service-credit rules for use case #44 (Statseeker: Network Service Assurance & Contract Intelligence).
// Pure functions: monitoring events + contract terms in, a decision with reasons out. No network calls.
//
// Input telemetry follows the shape of Statseeker's REST API v2.1 event records (ping state changes per
// device). Where customer data isn't available we use realistic simulated exports, labelled as such.

const MIN = 60_000;
const ms = (iso) => new Date(iso).getTime();
const minutes = (a, b) => Math.max(0, (b - a) / MIN);
const overlap = (a1, a2, b1, b2) => Math.max(0, Math.min(a2, b2) - Math.max(a1, b1));

/** Read a Statseeker-style export into down intervals and monitoring gaps, clipped to the period. */
export function parseTelemetry(exp, periodStart, periodEnd) {
  const objects = exp?.data?.objects ?? [];
  const device = objects.find((o) => o.type === "cdt_device")?.data?.[0] ?? {};
  const events = (objects.find((o) => o.type === "event_record")?.data ?? [])
    .filter((e) => e.deviceid === device.id || e.deviceid === undefined)
    .map((e) => ({ t: ms(e.time), type: e.event, state: e.state }))
    .sort((a, b) => a.t - b.t);

  const down = [], gaps = [];
  let downSince = null, gapSince = null;
  for (const e of events) {
    if (e.type === "ping_state" && e.state === "down" && downSince === null) downSince = e.t;
    if (e.type === "ping_state" && e.state === "up" && downSince !== null) { down.push([downSince, e.t]); downSince = null; }
    if (e.type === "poller_gap" && e.state === "start" && gapSince === null) gapSince = e.t;
    if (e.type === "poller_gap" && e.state === "end" && gapSince !== null) { gaps.push([gapSince, e.t]); gapSince = null; }
  }
  if (downSince !== null) down.push([downSince, periodEnd]);
  if (gapSince !== null) gaps.push([gapSince, periodEnd]);
  const clip = ([a, b]) => [Math.max(a, periodStart), Math.min(b, periodEnd)];
  return {
    device: { id: device.id, name: device.name, ipaddress: device.ipaddress },
    down: down.map(clip).filter(([a, b]) => b > a),
    gaps: gaps.map(clip).filter(([a, b]) => b > a),
    simulated: Boolean(exp?.simulated),
    source: exp?.source ?? "unknown",
  };
}

/**
 * Decide whether a service-credit claim is valid under the contract.
 * @param {object} contract  { provider, service, circuit_id, target_pct, monthly_fee, currency, credit_schedule[],
 *                             maintenance: { notice_hours, windows[] }, claim_window_days, max_gap_pct }
 * @param {object} period    { start, end } ISO dates
 * @param {object} telemetry from parseTelemetry
 * @param {string} asOf      ISO date the claim would be filed
 */
export function assessCredit(contract, period, telemetry, asOf) {
  const p0 = ms(period.start), p1 = ms(period.end);
  const periodMin = minutes(p0, p1);
  const reasons = [];
  const outages = [];

  // Which outage minutes are excluded by properly announced maintenance?
  const notice = (contract.maintenance?.notice_hours ?? 0) * 60 * MIN;
  const windows = (contract.maintenance?.windows ?? []).map((w) => ({
    start: ms(w.start), end: ms(w.end), announced: ms(w.announced_at), valid: ms(w.start) - ms(w.announced_at) >= notice, label: w.label ?? "maintenance",
  }));
  let downMin = 0, excludedMin = 0;
  for (const [a, b] of telemetry.down) {
    const total = minutes(a, b);
    let excl = 0, by = null;
    for (const w of windows) {
      const o = overlap(a, b, w.start, w.end) / MIN;
      if (o > 0 && w.valid) { excl += o; by = w.label; }
      if (o > 0 && !w.valid) reasons.push(`Maintenance "${w.label}" was announced only ${Math.round((w.start - w.announced) / 3_600_000)} h ahead (contract requires ${contract.maintenance.notice_hours} h), so it does not excuse the outage.`);
    }
    downMin += total; excludedMin += Math.min(excl, total);
    outages.push({ start: new Date(a).toISOString(), end: new Date(b).toISOString(), minutes: Math.round(total), excluded_minutes: Math.round(Math.min(excl, total)), excluded_by: by });
  }
  const gapMin = telemetry.gaps.reduce((s, [a, b]) => s + minutes(a, b), 0);
  const countedMin = downMin - excludedMin;
  const uptime = 100 * (1 - countedMin / periodMin);
  const round3 = (x) => Math.round(x * 1000) / 1000;

  const base = { provider: contract.provider, service: contract.service, circuit_id: contract.circuit_id, period,
    target_pct: contract.target_pct, uptime_pct: round3(uptime), period_minutes: Math.round(periodMin),
    downtime_minutes: Math.round(downMin), excluded_minutes: Math.round(excludedMin), counted_minutes: Math.round(countedMin),
    gap_minutes: Math.round(gapMin), outages, currency: contract.currency ?? "USD", monthly_fee: contract.monthly_fee };

  // 1. Is the monitoring complete enough to judge?
  const maxGap = contract.max_gap_pct ?? 1;
  if (100 * gapMin / periodMin > maxGap) {
    return { ...base, decision: "insufficient", credit_pct: 0, credit: 0,
      reasons: [...reasons, `Monitoring was missing for ${Math.round(gapMin)} min (${round3(100 * gapMin / periodMin)}% of the period), more than the ${maxGap}% the contract allows. Uptime can't be established from this data.`] };
  }
  // 2. Is the claim still in time?
  const deadline = p1 + (contract.claim_window_days ?? 30) * 24 * 60 * MIN;
  if (asOf && ms(asOf) > deadline) {
    return { ...base, decision: "invalid", credit_pct: 0, credit: 0,
      reasons: [...reasons, `The claim window closed on ${new Date(deadline).toISOString().slice(0, 10)} (${contract.claim_window_days} days after the period). A claim filed on ${asOf.slice(0, 10)} is too late.`] };
  }
  // 3. Was the SLA breached after exclusions?
  if (uptime >= contract.target_pct) {
    const why = excludedMin > 0
      ? `Measured uptime was ${round3(100 * (1 - downMin / periodMin))}% before exclusions, but ${Math.round(excludedMin)} min fell inside announced maintenance. After exclusions uptime is ${round3(uptime)}%, which meets the ${contract.target_pct}% target.`
      : `Uptime was ${round3(uptime)}%, which meets the ${contract.target_pct}% target.`;
    return { ...base, decision: "invalid", credit_pct: 0, credit: 0, reasons: [...reasons, why] };
  }
  // 4. Which credit tier applies?
  const tier = [...(contract.credit_schedule ?? [])].sort((a, b) => a.below - b.below).find((t) => uptime < t.below);
  const pct = tier?.credit_pct ?? 0;
  const credit = Math.round((contract.monthly_fee * pct) / 100 * 100) / 100;
  return { ...base, decision: "valid", credit_pct: pct, credit,
    reasons: [...reasons, `Uptime after exclusions was ${round3(uptime)}%, below the ${contract.target_pct}% target. ${Math.round(countedMin)} min of outage count against the SLA. The contract's schedule gives a ${pct}% credit on the ${contract.currency ?? "USD"} ${contract.monthly_fee} monthly fee.`] };
}

/** Plain-language period label for provider questions, e.g. "1–30 November 2026". */
export function periodLabel(period) {
  const a = new Date(period.start), b = new Date(ms(period.end) - 1);
  const mon = a.toLocaleString("en-GB", { month: "long", timeZone: "UTC" });
  return `${a.getUTCDate()}–${b.getUTCDate()} ${mon} ${a.getUTCFullYear()}`;
}
