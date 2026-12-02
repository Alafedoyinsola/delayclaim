// Demo cases for use case #44. Telemetry is SIMULATED in the shape of Statseeker REST API v2.1 exports
// (cdt_device + event_record objects), because real customer monitoring data isn't available.
// Providers, circuits and contracts are fictional. Each case states the outcome the rules must reach.

const device = { id: 4211, name: "lon-edge-rtr-01", ipaddress: "10.20.0.1" };
const exportOf = (events) => ({
  simulated: true,
  source: "Statseeker REST API v2.1-style export (simulated)",
  data: { objects: [{ type: "cdt_device", data: [device] }, { type: "event_record", data: events.map((e) => ({ deviceid: device.id, ...e })) }] },
});
const outage = (from, to) => [{ time: from, event: "ping_state", state: "down" }, { time: to, event: "ping_state", state: "up" }];
const gap = (from, to) => [{ time: from, event: "poller_gap", state: "start" }, { time: to, event: "poller_gap", state: "end" }];

const contract = (over = {}) => ({
  provider: "Northwind Fibre",
  service: "Dedicated Internet Access 1 Gbps, London HQ",
  circuit_id: "NWF-DIA-88213",
  target_pct: 99.9,
  monthly_fee: 4800,
  currency: "USD",
  credit_schedule: [{ below: 99.9, credit_pct: 10 }, { below: 99.5, credit_pct: 25 }, { below: 99.0, credit_pct: 50 }],
  maintenance: { notice_hours: 48, windows: [] },
  claim_window_days: 30,
  max_gap_pct: 1,
  ...over,
});
const contractText = (c) =>
  `Service Level Agreement between Contoso Retail Ltd ("Customer") and ${c.provider} ("Provider") for ${c.service}, circuit ${c.circuit_id}. ` +
  `Provider guarantees ${c.target_pct}% monthly availability. If availability falls below ${c.credit_schedule.map((t) => `${t.below}% the Customer is entitled to a credit of ${t.credit_pct}%`).join("; below ")} of the monthly recurring charge of ${c.currency} ${c.monthly_fee}. ` +
  `Planned maintenance is excluded from availability only if notified at least ${c.maintenance.notice_hours} hours in advance. ` +
  `Credit requests must be submitted within ${c.claim_window_days} days of the end of the affected month, with supporting monitoring data. ` +
  `Availability cannot be assessed for any month in which the Customer's monitoring was unavailable for more than ${c.max_gap_pct}% of the time.`;

const period = { start: "2026-11-01T00:00:00Z", end: "2026-12-01T00:00:00Z" };

const make = (id, title, expected, c, events, asOf = "2026-12-02T09:00:00Z") => ({
  id, title, expected, contract: c, contract_text: contractText(c), period, as_of: asOf, telemetry: exportOf(events),
});

export const CASES = [
  make("valid-unannounced-outage", "Unannounced 4 h 15 min outage: valid claim", { decision: "valid", credit_pct: 25, credit: 1200 },
    contract({ maintenance: { notice_hours: 48, windows: [{ label: "Core router upgrade", announced_at: "2026-11-16T10:00:00Z", start: "2026-11-20T02:00:00Z", end: "2026-11-20T03:00:00Z" }] } }),
    [...outage("2026-11-12T09:10:00Z", "2026-11-12T13:25:00Z"), ...outage("2026-11-20T02:00:00Z", "2026-11-20T02:40:00Z")]),

  make("invalid-announced-maintenance", "Outage inside properly announced maintenance: invalid claim", { decision: "invalid", credit_pct: 0 },
    contract({ maintenance: { notice_hours: 48, windows: [{ label: "Fibre splice, Docklands", announced_at: "2026-11-05T01:00:00Z", start: "2026-11-08T01:00:00Z", end: "2026-11-08T05:00:00Z" }] } }),
    [...outage("2026-11-08T01:00:00Z", "2026-11-08T04:30:00Z"), ...outage("2026-11-22T14:00:00Z", "2026-11-22T14:20:00Z")]),

  make("late-notice-maintenance", "Maintenance announced only 6 h ahead: it counts, valid claim", { decision: "valid", credit_pct: 10, credit: 480 },
    contract({ maintenance: { notice_hours: 48, windows: [{ label: "Emergency line card swap", announced_at: "2026-11-15T20:00:00Z", start: "2026-11-16T02:00:00Z", end: "2026-11-16T05:00:00Z" }] } }),
    outage("2026-11-16T02:00:00Z", "2026-11-16T05:00:00Z")),

  make("insufficient-monitoring-gap", "Monitoring down for 9 h: can't establish uptime", { decision: "insufficient", credit_pct: 0 },
    contract(),
    [...gap("2026-11-18T00:00:00Z", "2026-11-18T09:00:00Z"), ...outage("2026-11-18T03:00:00Z", "2026-11-18T06:00:00Z")]),

  make("expired-claim-window", "Valid breach, but filed after the 30-day window: invalid", { decision: "invalid", credit_pct: 0 },
    contract(),
    outage("2026-11-12T09:10:00Z", "2026-11-12T13:25:00Z"), "2027-01-15T09:00:00Z"),
];

export const caseById = (id) => CASES.find((c) => c.id === id);
