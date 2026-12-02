// Deterministic EU261 / UK261 compensation rules. This is our own logic: Telegraph supplies the
// verified facts (was the flight disrupted, how late), this file decides what the passenger is owed.
//
// Simplified rules (Regulation (EC) 261/2004 and the UK's retained version):
//   - Covered if the flight departs an EU/UK airport, or arrives in the EU/UK on an EU/UK airline.
//   - Delay of 3h+ at arrival, or a cancellation, can earn fixed compensation by distance band.
//   - Long flights (>3500 km) delayed 3-4h: the airline may cut the amount by 50%.
//   - "Extraordinary circumstances" (severe weather, ATC strikes, security) let the airline refuse.
// Known simplifications are listed in `caveats` so the user is never misled.

import { AIRPORTS } from "./airports.js";

const BANDS = {
  EU: { currency: "EUR", symbol: "€", short: 250, medium: 400, long: 600, law: "EU Regulation 261/2004" },
  UK: { currency: "GBP", symbol: "£", short: 220, medium: 350, long: 520, law: "UK Regulation 261 (UK261)" },
};

const EXTRAORDINARY = /weather|storm|snow|fog|hurricane|typhoon|volcan|air traffic control strike|atc strike|security|bird strike|political|unrest|drone/i;

export function distanceKm(fromCode, toCode) {
  const a = AIRPORTS[fromCode];
  const b = AIRPORTS[toCode];
  if (!a || !b) return null;
  const R = 6371;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

/**
 * @param {object} trip   { from, to, euUkCarrier, distanceKmOverride }
 * @param {object} facts  verified answer from Telegraph: { disrupted, status, delay_minutes, reason }
 */
export function assess(trip, facts) {
  const caveats = [];
  const from = AIRPORTS[trip.from];
  const to = AIRPORTS[trip.to];
  const km = trip.distanceKmOverride ?? distanceKm(trip.from, trip.to);
  if (km == null) {
    return { eligible: false, decision: "unknown_airport", explanation: `Unknown airport code. Pass --km <distance> to continue.`, caveats };
  }

  // Which regime applies? Departure airport wins; arrival only counts with an EU/UK airline.
  let regime = null;
  if (from?.region === "UK") regime = "UK";
  else if (from?.region === "EU") regime = "EU";
  else if (to?.region && trip.euUkCarrier) regime = to.region;
  if (!regime) {
    return {
      eligible: false,
      decision: "not_covered",
      explanation: `${trip.from}→${trip.to} is not covered: it does not depart the EU/UK, and arrivals only count on an EU/UK airline. If the airline is EU or UK based, say so and try again.`,
      distance_km: km,
      caveats,
    };
  }

  const band = BANDS[regime];
  const cancelled = /cancel/i.test(facts.status || "");
  const delay = Number(facts.delay_minutes ?? 0);

  if (!facts.disrupted && !cancelled) {
    return { eligible: false, decision: "no_disruption", explanation: "The providers that could see this flight reported it was not disrupted.", regime, distance_km: km, caveats };
  }
  if (!cancelled && delay < 180) {
    return {
      eligible: false,
      decision: "delay_too_short",
      explanation: `Verified delay is ${delay} min. ${band.law} requires 3 hours (180 min) or more at arrival.`,
      regime,
      distance_km: km,
      caveats,
    };
  }

  let amount = km <= 1500 ? band.short : km <= 3500 ? band.medium : band.long;
  if (km > 3500 && !cancelled && delay < 240) {
    amount = amount / 2;
    caveats.push("Long-haul delay of 3-4 hours: the airline may lawfully reduce compensation by 50%. Amount shown is the reduced figure.");
  }
  if (cancelled) {
    caveats.push("Cancellations only qualify if you were told less than 14 days before departure and were not offered a close re-route.");
  }
  if (facts.reason && EXTRAORDINARY.test(facts.reason)) {
    caveats.push(`Reported cause "${facts.reason}" may count as extraordinary circumstances, which lets the airline refuse. You can still claim and ask them to prove it.`);
  }
  if (trip.distanceKmOverride == null) {
    caveats.push("Distance is the great-circle distance between the two airports, which is how the regulation measures it.");
  }

  return {
    eligible: true,
    decision: cancelled ? "cancelled" : "delayed",
    regime,
    law: band.law,
    distance_km: km,
    amount,
    currency: band.currency,
    amount_display: `${band.symbol}${amount}`,
    explanation: cancelled
      ? `Flight was cancelled. Under ${band.law} a ${km} km flight earns ${band.symbol}${amount}.`
      : `Verified delay of ${delay} min on a ${km} km flight earns ${band.symbol}${amount} under ${band.law}.`,
    caveats,
  };
}
