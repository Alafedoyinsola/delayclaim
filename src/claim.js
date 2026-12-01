// Turns the agent's findings into a ready-to-send claim letter (Markdown) with an evidence appendix.
import { verifyUrl } from "./telegraph.js";

export function draftClaim({ trip, consensus: c, assessment, weather, purchases, simulated, readiness }) {
  const v = c.verdict;
  const what = assessment.decision === "cancelled" ? "This flight was cancelled." : `This flight arrived ${v.delay_minutes} minutes late.`;
  const travel = purchases.filter((p) => p.intent.startsWith("TRAVEL"));
  const total = purchases.reduce((s, p) => s + (p.price || 0), 0);

  const L = [];
  if (simulated) {
    L.push("> ⚠️ **SIMULATION.** This letter was produced from simulated data. Nothing was bought and it must not be sent.", "");
  }
  const realBlockers = (readiness?.blockers || []).filter((b) => !/simulated/i.test(b));
  if (realBlockers.length) {
    L.push(`> ⛔ **DRAFT, NOT READY TO SEND.** ${realBlockers.join(" ")} Get more evidence before sending (for example, re-check later with Watch mode).`, "");
  }
  L.push(
    `# Compensation claim: flight ${trip.flight} on ${trip.date}`,
    "",
    `To: ${trip.airline || "[Airline]"} Customer Relations`,
    `From: ${trip.passenger || "[Passenger name]"}${trip.booking ? ` (booking reference ${trip.booking})` : ""}`,
    "",
    "Dear Customer Relations team,",
    "",
    `I was booked on flight ${trip.flight} from ${trip.from} to ${trip.to} on ${trip.date}. ${what}`,
    "",
    `Under ${assessment.law}, a disruption of this kind on a ${assessment.distance_km} km flight entitles each passenger to **${assessment.amount_display}** in compensation. I am requesting that amount.`,
    "",
    `This disruption has been independently confirmed: ${c.explanation} The verifiable records are listed in the appendix.`,
    ""
  );

  if (weather?.verdict === "calm") {
    L.push(
      `I understand the cause has been given as "${v.reason}". Independent weather observations for both airports on ${trip.date} show no severe conditions (${weather.lines.join("; ")}). ` +
        "Weather therefore does not appear to be an extraordinary circumstance in this case. If you maintain that it was, please provide the specific evidence, as the regulation requires.",
      ""
    );
  } else if (v.reason) {
    L.push(`The reported cause was "${v.reason}". If you consider this an extraordinary circumstance, please provide evidence of it, as the regulation requires.`, "");
  }

  L.push(
    "Please pay the compensation within 14 days, or explain in writing why you are refusing.",
    "",
    "Yours sincerely,",
    trip.passenger || "[Passenger name]",
    "",
    "---",
    "",
    "## Appendix: verifiable evidence",
    "",
    `Bought autonomously through the Telegraph intelligence network for **$${total.toFixed(2)}** in total. Evidence strength: **${c.strength}** (${c.agreeing} of ${c.sources} sources agree).`,
    "",
    "| # | Evidence | Provider (rank) | Finding | Cost | Verify |",
    "|---|---|---|---|---|---|"
  );
  purchases.forEach((p, i) => {
    const r = p.result || {};
    const finding = p.intent.startsWith("TRAVEL")
      ? `${r.status ?? "?"}${r.delay_minutes ? `, ${r.delay_minutes} min` : ""}${r.reason ? `, "${r.reason}"` : ""}`
      : `${r.condition ?? "?"}, ${r.precipitation_mm ?? "?"} mm`;
    const verify = simulated ? "simulated" : `[signal](${verifyUrl(p.signal_hash)})`;
    L.push(`| ${i + 1} | ${p.label} | ${p.provider}${p.rank ? ` (#${p.rank})` : ""} | ${finding} | $${(p.price || 0).toFixed(2)} | ${verify} |`);
  });
  L.push("", "Receipt hashes:", "", ...purchases.map((p, i) => `${i + 1}. \`${p.receipt?.receipt_hash ?? p.signal_hash}\``));
  L.push("", `> Network: Telegraph ${simulated ? "(simulated)" : "**testnet**"}. Hackathon prototype: this is supporting evidence, not an official airline record.`);

  const notes = [...(assessment.caveats || []), ...(c.notes || [])];
  if (weather?.verdict === "severe") notes.push("Independent weather data shows severe conditions, so the airline's weather defence may hold. Claiming is still free.");
  if (travel.length < 2) notes.push("Only one source could be checked. Evidence is weaker than usual.");
  if (notes.length) L.push("", "## Notes for the passenger (remove before sending)", "", ...notes.map((n) => `- ${n}`));
  return L.join("\n") + "\n";
}
