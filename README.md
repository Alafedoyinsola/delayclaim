# DelayClaim

**An agent that builds an evidence-grade flight delay claim by buying proof from competing providers on [Telegraph](https://docs.telegraphprotocol.com/).**

**▶ Live app: https://delayclaim.onrender.com** · **Demo video (2 min): https://youtu.be/sMfXG3zi3aA** (free hosting: the first visit can take ~50 s to wake up)

Telegraph Hackathon Season II · Apps & Agents track · [Mission 15: Consumer Automation](https://hackathon.telegraphprotocol.com/missions/consumer-automation)

> Network: **Telegraph testnet**, paid in test USDC on **Base Sepolia**. This is a hackathon prototype, not legal advice.

---

## The problem

Under EU Regulation 261/2004 and the UK's version (UK261), a passenger whose flight arrives 3+ hours late, or is cancelled at short notice, is owed **€250 to €600 (£220 to £520)**. Much of this goes unclaimed because proving the disruption is tedious, and airlines often refuse by citing "extraordinary circumstances" such as weather.

## What DelayClaim does

You enter a flight. An autonomous agent then:

1. **Prices the case.** Works out the maximum you could be owed and sets an evidence budget of about 0.02% of it (capped at $0.10). If the route isn't covered by EU261/UK261 at all, it stops **before spending anything**.
2. **Buys evidence from several independent providers.** It reads Telegraph's leaderboard for `TRAVEL_DISRUPTION_GENERAL`, buys a first report from the top-ranked provider, then buys corroborating reports from other ranked providers in parallel (`POST /engine/v1/ask/{minerId}`), each paid with x402.
3. **Forms an honest consensus.** Each answer is classed as *disrupted*, *not disrupted*, *inconclusive* or *unusable*. Providers that say "not disrupted" but admit they cannot actually see the flight do **not** get a vote. The result has a strength score: strong, moderate or weak.
4. **Stops early when more proof can't help.** If the first report shows a delay far below 3 hours, it stops spending.
5. **Tests the airline's excuse.** If the reported cause is weather, it buys `WEATHER_FORECAST_VERIFY_GENERAL` observations for both airports. Calm weather is written into the letter as a rebuttal.
6. **Drafts the claim.** It applies the EU261/UK261 rules (distance bands, long-haul 50% reduction, cancellations, inbound flights on EU/UK carriers) and writes a ready-to-send letter with an appendix listing every purchase, its cost, its receipt hash and a public verification link.

### Flight-watch mode

Mission 15 asks for an agent that acts "the moment a delay crosses the compensation threshold". **Watch flight** does exactly that:

- Every interval it buys **one** status check ($0.01) from the best-ranked provider that can actually see the flight. Providers that answer "can't see it" are rotated out.
- A live gauge shows the reported delay climbing toward the 180-minute threshold.
- The moment a check shows 3h+ or a cancellation, it hands over to the full agent above: multi-source consensus, weather check and claim letter.
- Watching is capped (default 6 checks), stops if you close the page, and never starts for a route that can't be compensated.

Watching is cheap; investigating is thorough. On the web app press **Watch flight** (Simulation uses a "delay builds up" scenario); from the CLI add `--watch`.

## Why it's different

- **Multi-source, not single-oracle.** Telegraph ranks competing providers; DelayClaim uses that competition as cross-examination.
- **Honest about uncertainty.** Built from what we saw on the live network (see below), not from what we hoped to see.
- **Economically rational.** The spend is tied to the value at stake, with a hard cap and an early stop.
- **Verifiable by anyone.** Every fact links to `GET /engine/v1/signal/{signal_hash}` on the Telegraph node.

## Evidence from the live network

First live run, 29 Nov 2026, flight BA117 LHR→JFK (date 2026-11-28). **6 paid requests, $0.06 total** (wallet balance went from 20.00 to 19.94 test USDC): 4 delivered answers with receipts, and 2 that providers failed upstream after payment settled. Base Sepolia doesn't auto-refund those, so the agent counts them against its budget.

| Provider (leaderboard rank) | Answer | Our classification | Receipt hash |
|---|---|---|---|
| ChainSight (#1) | On time, "no known issues reported" | Not disrupted | `0xb01056ca11f794b0febc2557834108055270162f1b7cc3bd27f2f3a9ebcf929f` |
| VeriReceipt (#4) | `unverified`, no verdict | Unusable | `0x6990ab39d6c1fc100ea485231b08d897825689c0e04c8e4427c0d63a204ae9fb` |
| TxLens (#2) | Not disrupted, but "cannot be confirmed" for that date | **Inconclusive** | `0x1dc7fec0cf5d451673db3984c6c0523637c0adcd6422a23c8c0584ec6bdc90b0` |
| PREFLIGHT (#6) | No disruption, but "airline-side delays would not show in these sources" | **Inconclusive** | `0x26dabc4571a73fbb1c428344c79f298e281c53916920bb0a774cb5f2ddc6f381` |

Verify any of them: `https://devnode.telegraphprotocol.com/engine/v1/signal/<signal_hash>` (signal hashes are in the evidence JSON the CLI saves).

**What we learned:** many testnet providers read *live* feeds (ADS-B, FAA status, METAR) and cannot see a past flight. A naive integration would have reported "3 sources agree: on time, strong evidence", which is false. DelayClaim now reports this run as *1 usable source, weak evidence*. Best results come from checking flights **on the day** they are disrupted.

Full live results (runs, provider reliability, cost): [docs/RESULTS.md](docs/RESULTS.md), regenerated with `npm run results`.

### Check our receipts yourself (no wallet or key)

```bash
npm install
npm run verify-receipts
```

Every live purchase DelayClaim makes is recorded in [`evidence/receipts.json`](evidence/receipts.json). The script fetches each one from the Telegraph node (`GET /engine/v1/signal/{hash}`), **recomputes the keccak-256 hash of the returned record itself** using Telegraph's documented recipe, and checks that our wallet paid for it and the Intent matches. Current result: **44/44 receipts verified** across 11 live flight runs and 2 live #44 runs. Full numbers, including **$0.40 paid to providers that failed after payment**, are in [docs/RESULTS.md](docs/RESULTS.md).

## Second use case: #44 Network Service Assurance & Contract Intelligence (Statseeker)

The same engine, pointed at network contracts instead of airlines. **Live page: https://delayclaim.onrender.com/sla**

You give it a Statseeker-style monitoring export, the SLA (target, credit tiers, maintenance notice, claim window) and the period. DelayClaim:

1. **Applies the contract's own rules, deterministically** ([`src/sla/rules.js`](src/sla/rules.js)): adds up outages, excuses only maintenance announced with enough notice, refuses to judge if monitoring has too many gaps, checks the claim window, and picks the credit tier.
2. **Buys independent evidence on Telegraph** when money may be recoverable: an independent reading of the contract (`CONTRACT_OBLIGATION_AUDIT_GENERAL`) checked against the terms it applied, and `SLA_COMPLIANCE_GENERAL` from several ranked providers. Spend is capped at ~0.02% of the credit at stake. Invalid claims cost nothing.
3. **Decides valid / invalid / insufficient**, and only marks a claim ready to send when an independent provider confirms the breach and the telemetry is real. Then it drafts the credit request with every receipt.

| Scenario (`npm run sla -- --case <id>`) | Expected and tested outcome |
|---|---|
| `valid-unannounced-outage` | **Valid**: 99.41% vs 99.9%, USD 1,200 credit (25% tier); a 40-min outage inside announced maintenance is excused |
| `invalid-announced-maintenance` | **Invalid**: a 3.5 h outage inside maintenance announced 72 h ahead; 99.954% after exclusions; nothing bought |
| `late-notice-maintenance` | **Valid**: maintenance announced only 6 h ahead (contract needs 48 h) doesn't excuse the outage; USD 480 |
| `insufficient-monitoring-gap` | **Insufficient**: monitoring missing for 1.25% of the month (limit 1%), so uptime can't be established |
| `expired-claim-window` | **Invalid**: a real breach, but filed after the 30-day claim window |

**What's real and what's simulated:** the monitoring exports, provider and circuits are simulated (fictional, in the shape of Statseeker REST API v2.1 event records), because real customer telemetry isn't available. The Telegraph purchases are real: on live runs a provider read the contract and agreed with all three terms we applied, while the SLA providers couldn't see the fictional circuit, so DelayClaim correctly refused to mark the credit ready to send. Tests: [`test/sla.test.js`](test/sla.test.js).

## Mission 15 failure cases

The Mission 15 brief asks entrants to demonstrate these cases. Each one is a simulation scenario you can run and an automated test (`test/mission15.test.js`):

| Case from the brief | What DelayClaim does | Try it |
|---|---|---|
| Cancelled flight with missing evidence | If no provider can see the flight, it says **"Missing evidence"**, drafts nothing and reports what it spent. If only one source says "cancelled", it drafts the letter but marks it **"not ready to send"** | `--simulate --scenario missing-evidence` · `--scenario cancelled-weak` |
| Rejected user authorization | **Send to airline** needs explicit approval plus confirmations only the passenger can give (booked and checked in; for cancellations, notice under 14 days). "Don't send" is recorded and nothing goes out | Web app → run a check → **Send to airline…** |
| Never act irreversibly without consent | DelayClaim **never sends anything itself**. Approval opens the letter in the passenger's own email app. Simulated claims and claims with fewer than 2 agreeing sources can't be authorized at all | `test/mission15.test.js` |
| Spending limits and failures | Budget cap, early stop, provider skipped for 6 h after it fails post-payment, a refused payment stops the run | `test/evidence.test.js` |

## Quick start

Requirements: **Node.js 20+**.

```bash
git clone https://github.com/Alafedoyinsola/delayclaim.git
cd delayclaim
npm install
npm test                 # 51 tests: EU261/UK261 rules, consensus, budget, watch mode, Mission 15 failure cases, receipt hashing, use case #44
```

### Try it without a wallet (simulation, clearly labelled)

```bash
npm start                # web app on http://localhost:3000 (Simulation mode is the default)
npm run claim -- --flight BA117 --from LHR --to JFK --date 2026-11-28 --simulate
```

Scenarios: `--scenario weather-excuse` (default), `real-storm`, `on-time`, `delay-builds`, `missing-evidence`, `cancelled-weak`.

Watch a flight (simulated): `npm run claim -- --flight BA117 --from LHR --to JFK --date 2026-11-29 --simulate --scenario delay-builds --watch --every 2`

### Free price check against the live network

```bash
npm run claim -- --flight BA117 --from LHR --to JFK --date 2026-11-28 --dry-run
# Telegraph quote for TRAVEL_DISRUPTION_GENERAL: $0.01 per source on eip155:84532. Nothing paid.
```

### Live run on Telegraph testnet

1. Create a throwaway testnet wallet (saved to `.env`, which git ignores):
   ```bash
   npm run wallet
   ```
2. Get free test USDC for that address on **Base Sepolia** at <https://faucet.circle.com>. No ETH is needed: x402 payments are signed authorizations and the facilitator pays gas.
3. Run a claim:
   ```bash
   npm run claim -- --flight BA117 --from LHR --to JFK --date 2026-11-29 --name "Your Name"
   ```
   Output: a live log of every purchase, then `claims/<flight>-<date>.md` (the letter) and `.json` (all evidence and receipts).

Or run `npm start` and switch the web app to **Live testnet**.

### CLI options

| Option | Meaning |
|---|---|
| `--flight`, `--from`, `--to`, `--date` | Required. IATA airport codes, date as YYYY-MM-DD |
| `--name`, `--airline`, `--booking` | Optional details for the letter |
| `--eu-carrier` | The airline is EU/UK based (needed for flights **into** the EU/UK) |
| `--km <n>` | Distance, if an airport isn't in the built-in table |
| `--sources <n>` | Providers to consult (default 4) |
| `--dry-run` | Free price quote only |
| `--simulate`, `--scenario <name>` | No wallet, fake data, clearly labelled |
| `--watch`, `--every <s>`, `--max-checks <n>`, `--threshold <min>` | Flight-watch mode: one $0.01 check per interval (default 600 s, max 24 checks), full investigation once the delay reaches the threshold (default 180 min) |

### Configuration

Copy `.env.example` to `.env` (or let `npm run wallet` create it). All variables are optional except the key for live runs.

| Variable | Default | Purpose |
|---|---|---|
| `EVM_PRIVATE_KEY` | none | Testnet wallet key used to sign x402 payments. Without it, only Simulation and `--dry-run` work. **Never use a key that holds real funds.** |
| `TELEGRAPH_NODE` | `https://devnode.telegraphprotocol.com` | Telegraph node to query |
| `MAX_PAYMENT_UUSDC` | `50000` ($0.05) | Hard cap per single payment, in 6-decimal USDC units |
| `DEMO_MAX_TOTAL_USD` | `1` | Web server only: total live spend allowed across all visitors |
| `DEMO_RUNS_PER_IP_HOUR` | `5` | Web server only: live runs per visitor per hour |
| `PORT` | `3000` | Web server port |

### Deploy

The repo includes a [Render Blueprint](render.yaml). In Render choose **New → Blueprint**, pick this repo, then set `EVM_PRIVATE_KEY` (testnet only) in the dashboard. Without it, the deployed site runs in Simulation mode only. The health check is `GET /api/config`.

## Costs and safety

| | |
|---|---|
| Price per provider answer | $0.01 on testnet (dynamic; read from each 402 challenge) |
| Typical claim | 4–6 purchases, **$0.04–0.06** |
| Per-claim budget | ~0.02% of the claim value, min $0.02, **hard cap $0.10** |
| Per-payment cap | `MAX_PAYMENT_UUSDC` (default $0.05), enforced by the x402 client's `spendControls` |
| Web demo limits | `DEMO_MAX_TOTAL_USD` total (default $1), `DEMO_RUNS_PER_IP_HOUR` live runs per visitor (default 5) |
| Refused payment | Stops the whole run immediately; nothing is paid |
| Keys | Private key only in `.env` / server environment; never sent to the browser |
| Privacy | Telegraph requests are public. DelayClaim sends only flight number, route and date, never the passenger's name |

## How it works

```
 browser / CLI
      │  flight, route, date
      ▼
 agent.js ── assess ceiling (EU261/UK261) ── not covered? stop, $0 spent
      │
      ├─ rankedMiners(TRAVEL_DISRUPTION_GENERAL)   GET /engine/v1/intents/{i}/miners + /leaderboard/miners
      ├─ quote → buy (x402)  ×1  top-ranked         POST /engine/v1/ask/{minerId}  → 402 → sign → 200 + X-TELEGRAPH-RECEIPT
      ├─ worth corroborating?  → buy ×3 in parallel
      ├─ consensus()  yes / no / inconclusive / unusable
      ├─ assess()  → amount, caveats
      ├─ weather excuse?  → buy WEATHER_FORECAST_VERIFY_GENERAL ×2
      └─ draftClaim()  letter + receipts appendix
```

| File | Role |
|---|---|
| `src/telegraph.js` | Telegraph client: ranked providers, free quotes, x402 purchase, receipts, signal lookup |
| `src/agent.js` | The agent: budget, purchases, early stop, consensus, weather check, letter |
| `src/evidence.js` | Pure logic: answer classification, consensus, weather verdict, budget |
| `src/compensation.js` | EU261 / UK261 rules |
| `src/claim.js` | Claim letter and evidence appendix |
| `src/watch.js` | Flight-watch mode: cheap periodic checks, provider rotation, hand-over to the agent |
| `src/simulate.js` | Offline provider with the same interface (for development and demos) |
| `src/server.js` | Web server; streams agent events to the page with Server-Sent Events |
| `public/index.html` | The web app |
| `src/ledger.js` | Public receipts ledger and independent signal-hash verification |
| `scripts/verify-receipts.js` | `npm run verify-receipts`: re-checks every recorded receipt against the node |
| `scripts/new-wallet.js` | Creates a throwaway testnet wallet and writes it to `.env` |
| `test/` | Unit tests for compensation rules, evidence consensus and watch mode |
| `docs/` | Hackathon submission, demo script and post drafts |
| `video/`, `voiceover/` | Tooling used to render the demo video |

## Known limitations

- **Testnet only.** Payments are test USDC; no real money moves.
- **Provider coverage.** Many testnet providers only see live data, so past flights often come back inconclusive. DelayClaim reports that honestly rather than guessing.
- **Simplified law.** Distance is great-circle between airports; rules for connecting flights, re-routing offers and some notice periods are simplified and flagged in the letter's notes. Not legal advice.
- **Built-in airport table** of ~40 airports; use `--km` for others.
- **Base Sepolia payments for failed upstream calls are not auto-refunded** (they are on Ethereum Sepolia via escrow). The agent counts them against the budget honestly, and skips a provider for 6 hours after it fails post-payment, so it is not charged twice.
- The claim is **drafted**, not sent. The passenger stays in control.

## Contributing

Issues and pull requests are welcome, especially: more airports, connecting-flight rules, and reports of how specific Telegraph providers answer for real flights. If you reproduce a live run, please open an issue with your signal hashes.

## License

MIT
