// Turns the assessment + Telegraph evidence into a ready-to-send claim letter (Markdown).

export function draftClaim({ trip, facts, assessment, evidence }) {
  const r = evidence.receipt || {};
  const lines = [
    `# Compensation claim: flight ${trip.flight} on ${trip.date}`,
    "",
    `To: ${trip.airline || "[Airline]"} Customer Relations`,
    `From: ${trip.passenger || "[Passenger name]"}${trip.booking ? ` (booking reference ${trip.booking})` : ""}`,
    "",
    "Dear Customer Relations team,",
    "",
    `I was booked on flight ${trip.flight} from ${trip.from} to ${trip.to} on ${trip.date}. ` +
      (assessment.decision === "cancelled"
        ? "This flight was cancelled."
        : `This flight arrived ${facts.delay_minutes} minutes late.`),
    "",
    `Under ${assessment.law}, a disruption of this kind on a ${assessment.distance_km} km flight entitles each passenger to ` +
      `**${assessment.amount_display}** in compensation. I am requesting that amount.`,
    "",
    facts.reason
      ? `The reported cause was: "${facts.reason}". If you consider this an extraordinary circumstance, please provide evidence of it, as the regulation requires.`
      : "If you believe an extraordinary circumstance applies, please provide evidence of it, as the regulation requires.",
    "",
    "Please pay the compensation to me within 14 days, or explain in writing why you are refusing.",
    "",
    "Yours sincerely,",
    trip.passenger || "[Passenger name]",
    "",
    "---",
    "",
    "## Evidence: independently verified disruption report",
    "",
    "This disruption was verified through the Telegraph intelligence network. Anyone can look up the record below.",
    "",
    `| Field | Value |`,
    `|---|---|`,
    `| Reported status | ${facts.status ?? "n/a"} |`,
    `| Delay (minutes) | ${facts.delay_minutes ?? "n/a"} |`,
    `| Intent | ${evidence.answer.intent} |`,
    `| Answering provider | ${evidence.answer.miner_name ?? ""} (id ${evidence.answer.miner_id}) |`,
    `| Signal hash | \`${evidence.answer.signal_hash}\` |`,
    `| Receipt hash | \`${r.receipt_hash ?? "n/a"}\` |`,
    `| Payment | ${r.amount_uusdc ? `${Number(r.amount_uusdc) / 1e6} USDC` : "n/a"} on ${r.chain ?? "n/a"}${r.tx_hash ? `, tx \`${r.tx_hash}\`` : ""} |`,
    `| Verify at | ${evidence.node}/engine/v1/signal/${evidence.answer.signal_hash} |`,
    "",
    "> Network: Telegraph **testnet**. This is a hackathon prototype; treat the report as supporting evidence, not as an official airline record.",
  ];
  if (assessment.caveats?.length) {
    lines.push("", "## Notes for the passenger (remove before sending)", "", ...assessment.caveats.map((c) => `- ${c}`));
  }
  return lines.join("\n") + "\n";
}
