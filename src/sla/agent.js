// Use case #44 agent: Network Service Assurance & Contract Intelligence (Statseeker).
//
//   1. Read the Statseeker-style monitoring export and apply the contract (rules.js): outages, announced
//      maintenance, monitoring gaps, claim window, credit tier. Deterministic, no spending.
//   2. If there may be money to recover (valid or unclear), buy independent evidence on Telegraph:
//        - CONTRACT_OBLIGATION_AUDIT_GENERAL: an independent reading of the contract text
//        - SLA_COMPLIANCE_GENERAL from 2+ ranked providers: did the service meet its SLA that month?
//      Spend is capped at ~0.02% of the credit at stake (never more than $0.10).
//   3. Decide: valid / invalid / insufficient, and whether it's ready to send (needs independent confirmation
//      and real, not simulated, telemetry). Draft the credit request with every receipt attached.

import { parseTelemetry, assessCredit, periodLabel } from "./rules.js";
import { evidenceBudget } from "../evidence.js";
import { verifyUrl } from "../telegraph.js";

export const SLA_INTENT = "SLA_COMPLIANCE_GENERAL";
export const CONTRACT_INTENT = "CONTRACT_OBLIGATION_AUDIT_GENERAL";
const LIMITATION = /cannot|can't|unable|no (public )?data|not (publicly )?available|unknown|not found|no record|insufficient/i;

/** confirms (SLA breached) | contradicts (SLA met) | inconclusive | unusable */
export function classifySlaAnswer(a) {
  const r = a?.result || {};
  if (a?.field_status?.compliant !== "ok" || typeof r.compliant !== "boolean") {
    return LIMITATION.test(JSON.stringify(r)) ? "inconclusive" : "unusable";
  }
  return r.compliant ? "contradicts" : "confirms";
}

/** Does the independent contract reading agree with the terms we applied? */
export function checkContractReading(result, contract) {
  const text = JSON.stringify(result || {}).toLowerCase();
  const checks = {
    target: text.includes(String(contract.target_pct)),
    notice: text.includes(`${contract.maintenance?.notice_hours}`) && /maintenance|notice/.test(text),
    credit: contract.credit_schedule.some((t) => text.includes(`${t.credit_pct}%`) || text.includes(`${t.credit_pct} %`) || text.includes(`${t.credit_pct} percent`)),
  };
  const agreed = Object.values(checks).filter(Boolean).length;
  return { checks, agreed, verdict: agreed >= 2 ? "agrees" : agreed === 0 ? "unclear" : "partly" };
}

export function slaReadiness(assessment, votes, simulated) {
  const blockers = [];
  const confirms = votes.filter((v) => v === "confirms").length;
  const contradicts = votes.filter((v) => v === "contradicts").length;
  if (assessment.decision !== "valid") blockers.push(`The claim is ${assessment.decision}.`);
  if (confirms === 0) blockers.push("No independent Telegraph provider confirmed the breach; only our own monitoring shows it.");
  else if (contradicts >= confirms) blockers.push(`Independent providers disagree (${confirms} confirm the breach, ${contradicts} say the SLA was met).`);
  if (simulated) blockers.push("The monitoring data is simulated. Simulated claims can never be sent.");
  return { ready: blockers.length === 0, blockers, confirms, contradicts,
    confirmations: ["The monitoring export is complete and unedited for the period.", "No outage was caused by our own equipment or changes."] };
}

export async function runSlaClaim(kase, { provider, privateKey, emit = () => {}, maxSpendUsd = 0.1, sources = 3 }) {
  const c = kase.contract;
  const telemetry = parseTelemetry(kase.telemetry, Date.parse(kase.period.start), Date.parse(kase.period.end));
  emit({ type: "step", text: `${c.provider} · ${c.service} · circuit ${c.circuit_id} · ${periodLabel(kase.period)}` });
  emit({ type: "step", text: `Monitoring: ${telemetry.source}, device ${telemetry.device.name}. ${telemetry.down.length} outage(s), ${telemetry.gaps.length} monitoring gap(s).` });

  // ---- 1. Deterministic assessment ----
  const assessment = assessCredit(c, kase.period, telemetry, kase.as_of);
  emit({ type: "sla-assessment", ...assessment });

  const purchases = [];
  let spent = 0;
  const atStake = c.monthly_fee * Math.max(...c.credit_schedule.map((t) => t.credit_pct)) / 100;
  const budget = evidenceBudget(atStake, maxSpendUsd);
  const worthBuying = assessment.decision === "valid" || assessment.decision === "insufficient";
  if (!worthBuying) {
    emit({ type: "decision", text: `No credit is recoverable (${assessment.reasons.at(-1)}) Nothing bought.` });
  } else {
    emit({ type: "budget", stake: `${c.currency} ${atStake}`, budget, text: `Up to ${c.currency} ${atStake} in credits at stake. Evidence budget: $${budget.toFixed(2)}.` });
  }

  async function purchase(intent, params, miner, label) {
    const q = await provider.quote(intent, params, miner?.id).catch(() => null);
    if (!q) { emit({ type: "skip", text: `${miner?.name ?? "Provider"} unavailable: skipped, nothing paid.` }); return null; }
    if (spent + q.price_usd > budget + 1e-9) { emit({ type: "skip", text: `Would exceed the $${budget.toFixed(2)} budget: not bought.` }); return null; }
    spent += q.price_usd;
    const id = `${intent}:${miner?.id ?? "routed"}:${purchases.length}`;
    emit({ type: "buying", id, intent, label, provider: miner?.name ?? "top-ranked provider", rank: miner?.rank, price: q.price_usd });
    try {
      const { answer, receipt } = await provider.buy(intent, params, privateKey, miner?.id);
      const rec = { id, intent, label, params, simulated: Boolean(provider.simulated), provider: answer.miner_name ?? miner?.name ?? answer.miner_id,
        miner_id: answer.miner_id, rank: miner?.rank ?? null, price: receipt?.amount_uusdc ? Number(receipt.amount_uusdc) / 1e6 : answer.cost_usd ?? q.price_usd,
        result: answer.result, field_status: answer.field_status, signal_hash: answer.signal_hash, receipt };
      if (intent === SLA_INTENT) rec.vote = classifySlaAnswer(rec);
      purchases.push(rec);
      emit({ type: "bought", ...rec });
      return rec;
    } catch (e) {
      if (/failed with 402/.test(e.message)) { spent -= q.price_usd; throw new Error("Payment refused by Telegraph. Is the wallet funded? Nothing was paid."); }
      emit({ type: "failed", id, intent, text: e.message.slice(0, 200) });
      return null;
    }
  }

  let contractCheck = null;
  if (worthBuying) {
    // ---- 2a. Independent reading of the contract ----
    emit({ type: "step", text: "Buying an independent reading of the contract…" });
    const cm = await provider.rankedMiners(CONTRACT_INTENT).catch(() => []);
    // Fall back to the next-ranked provider if one rejects the contract (at most 3 tries, inside the budget).
    let cr = null;
    for (const m of cm.slice(0, 3)) { cr = await purchase(CONTRACT_INTENT, { contract: kase.contract_text }, m, "Contract reading"); if (cr || spent + 0.01 > budget) break; }
    if (cr) { contractCheck = checkContractReading(cr.result, c); emit({ type: "contract-check", ...contractCheck }); }

    // ---- 2b. Independent SLA checks from several ranked providers ----
    emit({ type: "step", text: `Asking ${sources} ranked providers whether ${c.provider} met its SLA…` });
    const sm = (await provider.rankedMiners(SLA_INTENT).catch(() => [])).slice(0, sources + 3);
    const params = { service: `${c.provider} ${c.service} (circuit ${c.circuit_id})`, period: periodLabel(kase.period) };
    let got = 0;
    for (let i = 0; i < sm.length && got < sources; i += sources - got) {
      const batch = sm.slice(i, i + (sources - got));
      const r = await Promise.all(batch.map((m) => purchase(SLA_INTENT, params, m, "Independent SLA check")));
      got += r.filter(Boolean).length;
      if (spent + 0.01 > budget) break;
    }
  }

  const votes = purchases.filter((p) => p.intent === SLA_INTENT).map((p) => p.vote);
  const readiness = slaReadiness(assessment, votes, telemetry.simulated);
  const tally = { confirms: readiness.confirms, contradicts: readiness.contradicts, inconclusive: votes.filter((v) => v === "inconclusive").length, unusable: votes.filter((v) => v === "unusable").length };
  if (votes.length) emit({ type: "sla-consensus", ...tally, text: `${tally.confirms} confirm the breach, ${tally.contradicts} say the SLA was met, ${tally.inconclusive} couldn't see the service, ${tally.unusable} gave no usable answer.` });
  emit({ type: "readiness", ...readiness });

  const letter = assessment.decision === "valid" ? draftCreditRequest({ kase, assessment, purchases, contractCheck, readiness, simulated: telemetry.simulated }) : null;
  if (letter) emit({ type: "claim", markdown: letter, amount: `${c.currency} ${assessment.credit}` });
  const result = { kind: "sla", case: kase.id, simulated: Boolean(provider.simulated), telemetry_simulated: telemetry.simulated, budget, spent: Math.round(spent * 100) / 100,
    assessment, contractCheck, tally, readiness, purchases, claim: letter };
  emit({ type: "done", spent: result.spent, budget, purchases: purchases.length, simulated: result.simulated });
  return result;
}

export function draftCreditRequest({ kase, assessment: a, purchases, contractCheck, readiness, simulated }) {
  const c = kase.contract;
  const L = [];
  if (simulated) L.push("> ⚠️ **SIMULATED MONITORING DATA.** This request was produced from a simulated Statseeker-style export for a fictional circuit. It must not be sent.", "");
  const real = readiness.blockers.filter((b) => !/simulated/i.test(b) && !/is valid/.test(b));
  if (real.length) L.push(`> ⛔ **DRAFT, NOT READY TO SEND.** ${real.join(" ")}`, "");
  L.push(`# Service credit request: ${c.service}, circuit ${c.circuit_id}`, "", `To: ${c.provider} Service Assurance`, `From: Contoso Retail Ltd, Network Operations`, "",
    `Under our Service Level Agreement, ${c.provider} guarantees ${c.target_pct}% monthly availability for circuit ${c.circuit_id}. For ${periodLabel(kase.period)}, availability was **${a.uptime_pct}%**.`, "",
    `Our monitoring recorded ${a.downtime_minutes} minutes of outage. ${a.excluded_minutes} minutes fell inside planned maintenance notified at least ${c.maintenance.notice_hours} hours in advance and are excluded; the remaining **${a.counted_minutes} minutes** count against the SLA.`, "",
    `Under the credit schedule, availability below ${[...c.credit_schedule].sort((x, y) => x.below - y.below).find((t) => a.uptime_pct < t.below)?.below}% gives a ${a.credit_pct}% credit on the monthly charge of ${c.currency} ${c.monthly_fee}. We request a credit of **${c.currency} ${a.credit}**, within the ${c.claim_window_days}-day claim window.`, "",
    "## Outages", "", "| Start (UTC) | End (UTC) | Minutes | Excluded | Reason excluded |", "|---|---|---|---|---|",
    ...a.outages.map((o) => `| ${o.start.slice(0, 16).replace("T", " ")} | ${o.end.slice(0, 16).replace("T", " ")} | ${o.minutes} | ${o.excluded_minutes} | ${o.excluded_by ?? "none"} |`), "");
  if (purchases.length) {
    L.push("## Appendix: independent evidence bought through Telegraph", "",
      `Contract reading: ${contractCheck ? `${contractCheck.verdict} with the terms applied (target ${contractCheck.checks.target ? "✓" : "?"}, maintenance notice ${contractCheck.checks.notice ? "✓" : "?"}, credit tiers ${contractCheck.checks.credit ? "✓" : "?"})` : "not obtained"}.`,
      `Independent SLA checks: ${readiness.confirms} confirm the breach, ${readiness.contradicts} say the SLA was met.`, "",
      "| # | Evidence | Provider | Finding | Cost | Verify |", "|---|---|---|---|---|---|",
      ...purchases.map((p, i) => {
        const r = p.result || {};
        const f = p.intent === SLA_INTENT ? `${p.vote}${typeof r.uptime_pct === "number" ? `, uptime ${r.uptime_pct}%` : ""}` : (r.verdict || r.summary || "contract read").toString().slice(0, 60);
        return `| ${i + 1} | ${p.label} | ${p.provider} | ${f} | $${(p.price || 0).toFixed(2)} | ${p.simulated ? "simulated" : `[signal](${verifyUrl(p.signal_hash)})`} |`;
      }), "");
  }
  L.push("> Hackathon prototype on Telegraph testnet (use case #44, Statseeker). Not legal advice.");
  return L.join("\n") + "\n";
}
