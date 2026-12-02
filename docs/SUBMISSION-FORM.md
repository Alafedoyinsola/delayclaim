# Anjoman "Submit to the hackathon" form: ready-to-paste answers

Form: https://anjoman.ai/dashboard/submit (sign in first). On 2 Dec it still showed the old Dec 1 cutoff and was closed; Telegraph extended the deadline to **Dec 3, 23:59 UTC** and said the submission link would be shared accordingly.

---

## 1. Your entry

| Field | Answer |
|---|---|
| Team or project name | DelayClaim |
| Contact | (your email: typed into the form only, not stored in this public repo) |
| GitHub username | Alafedoyinsola (has starred telegraphprotocol/bounties) |
| What may Telegraph share publicly? | All: Text, Images, Recordings, Tutorials, Anjoman experiences |
| Buyer introductions | Yes |

---

## Track 3: Apps, App 1

| Field | Answer |
|---|---|
| Project name | DelayClaim |
| GitHub repository | https://github.com/Alafedoyinsola/delayclaim |
| Working or reviewer-access link | https://delayclaim.onrender.com |
| Demo video link | https://youtu.be/sMfXG3zi3aA |
| Live app link | https://delayclaim.onrender.com |
| Missions it serves | Consumer Automation |

### Who is it for?
Air passengers whose flight from the EU or UK (or into it on an EU/UK airline) lands 3+ hours late or is cancelled at short notice, and who are owed €250–600 / £220–520 but rarely claim. It happens on thousands of flights a day; for a frequent flyer, a few times a year. The same engine serves enterprise network teams checking whether a provider met its SLA and whether a service credit is owed (use case #44, Statseeker).

### What does it improve?
Today a passenger either gives up, fills in forms alone against an airline that often cites "adverse weather", or gives a commission-based claim service a share of the payout and trusts its data. DelayClaim buys independent proof from several ranked Telegraph providers for cents (typically $0.04–0.06), tests a weather excuse with bought weather data, and drafts the claim in under a minute with a receipt for every fact.

### What does it do today?
Live on Telegraph testnet. For a flight, route and date it caps its own spend at ~0.02% of the claim (max $0.10), pays four ranked TRAVEL_DISRUPTION_GENERAL providers $0.01 each over x402 on Base Sepolia, discards answers from providers that admit they can't see the flight, and needs two agreeing sources before a claim can be sent. If weather is blamed it buys WEATHER_FORECAST_VERIFY_GENERAL for both airports. Watch mode checks a flight for $0.01 at a time and starts the full check once the delay passes 3 hours. Sending needs explicit user approval and opens the passenger's own email app; DelayClaim never sends anything itself. 44 live receipts, all re-verified independently. A run takes about 10–30 seconds.

### Why would someone adopt it?
Passengers keep the whole payout instead of a commission, and every fact in the letter can be checked by the airline. For Telegraph it creates repeat, paid demand for two Intents. Before production: testnet providers mostly read live feeds and can't see past flights (none of the 37 answers we bought actually saw the flight), several fail after payment, and the legal rules are simplified. It needs mainnet providers with real airline data and a reviewed legal model.

### How can someone try it, and who maintains it?
Open https://delayclaim.onrender.com and press "Build my case" (Simulation needs no wallet; switch to Live testnet for real purchases), or https://delayclaim.onrender.com/sla for use case #44. Developers: `git clone https://github.com/Alafedoyinsola/delayclaim && npm install && npm start`. Maintained by @Alafedoyinsola on GitHub; issues welcome.

### Purchased intelligence and outcome
TRAVEL_DISRUPTION_GENERAL from up to four ranked providers per flight (11 live runs, 37 answers: 19 inconclusive, 18 unusable, none that saw the flight (an independent tester showed the one "on time" provider was reporting an absence of news, not the flight); no run had two providers agreeing on a disruption, so no claim was sent). WEATHER_FORECAST_VERIFY_GENERAL when an airline blames weather. For #44: CONTRACT_OBLIGATION_AUDIT_GENERAL (a provider read the SLA and agreed with the target, maintenance notice and credit tiers we applied) and SLA_COMPLIANCE_GENERAL (providers couldn't see the fictional circuit, so the credit wasn't marked ready to send).

### How to run it
Prerequisites: Node.js 20+. `npm install`, then `npm test` (51 tests). Simulation: `npm run claim -- --flight BA117 --from LHR --to JFK --date 2026-11-28 --simulate`. Live: `npm run wallet`, get free Base Sepolia test USDC for the printed address at faucet.circle.com (no ETH needed), then run the same command without `--simulate`. Expected: a live log of purchases with receipts, a verdict, and `claims/<flight>-<date>.md`. #44: `npm run sla -- --case valid-unannounced-outage --simulate`. Network: Telegraph testnet node, x402 on Base Sepolia. Cost: $0.04–0.10 per run. Limits: testnet only, providers often can't see past flights, simplified EU261/UK261 rules, #44 monitoring data is simulated. Full guide: README.

### Evidence
Receipts ledger: https://github.com/Alafedoyinsola/delayclaim/blob/main/evidence/receipts.json (44 receipts). Anyone can re-check them with `npm run verify-receipts`: it fetches each signal from the node, recomputes its keccak-256 hash and checks our wallet (0x8d852189b649026aFab3665fA02BBe016e526519) paid for it. Results page with every run and the on-chain spend ($0.84, of which $0.40 went to providers that failed after payment): https://github.com/Alafedoyinsola/delayclaim/blob/main/docs/RESULTS.md. Tests: 51 passing, including the Mission 15 failure cases and the five #44 scenarios.

### Short public summary
DelayClaim is an agent that buys independent proof of a flight delay from competing Telegraph providers, refuses to count providers that can't see the flight, tests the airline's weather excuse, and drafts an EU261/UK261 claim with a receipt for every fact. The same engine handles use case #44: it checks a network provider's SLA against Statseeker-style monitoring and drafts service-credit requests. Mission 15, Consumer Automation. Try it at delayclaim.onrender.com; code, tests and receipts at github.com/Alafedoyinsola/delayclaim.

### Links (one per line)
https://x.com/DeeExchang17812/status/2127175463256625380
https://x.com/DeeExchang17812/status/2128034781891793227
https://youtu.be/sMfXG3zi3aA
https://github.com/telegraphprotocol/bounties/issues/203#issuecomment-7318238462
https://github.com/telegraphprotocol/bounties/issues/203#issuecomment-7339226994
https://github.com/Alafedoyinsola/delayclaim/blob/main/docs/RESULTS.md
https://delayclaim.onrender.com/sla
