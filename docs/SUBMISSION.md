# DelayClaim: submission notes

Working copy of what goes into the H2 submission form. Fill the `TODO`s before submitting.

## 1. Project details

| Field | Value |
|---|---|
| Project name | DelayClaim |
| Track | Apps & Agents |
| Mission | 15 · Consumer Automation |
| Intents bought | `TRAVEL_DISRUPTION_GENERAL`, `WEATHER_FORECAST_VERIFY_GENERAL` |
| Network | Telegraph testnet node `https://devnode.telegraphprotocol.com`, x402 on Base Sepolia (`eip155:84532`) |
| Live app | https://delayclaim.onrender.com |
| Repository | https://github.com/Alafedoyinsola/delayclaim |
| GitHub user who starred `telegraphprotocol/bounties` | Alafedoyinsola (verified starred) |
| Team / contact | TODO |

## 2. Short commercial summary (the five questions)

**01 Who is it for?**
Air passengers on flights departing the EU/UK, or arriving there on an EU/UK airline, whose flight was delayed 3+ hours or cancelled at short notice. Disruptions happen every day across European airports, so the problem recurs constantly; for an individual it may come up a few times a year.

**02 What does it improve?**
It replaces "trust me" with independently verified, receipt-backed evidence, and it challenges the most common refusal (weather) with independent weather data. It turns hours of form-filling into a drafted claim in under a minute.

**03 What does it do today?**
For any flight and date, it autonomously buys disruption reports from up to 4 ranked Telegraph providers, forms a consensus that ignores providers who can't see the flight, buys weather observations when weather is blamed, applies EU261/UK261 rules, and drafts a claim letter with every receipt attached. Testnet; typical cost $0.04–0.06 per claim.

**04 Why would someone adopt it?**
Commission-based claim services keep a share of the payout. DelayClaim's evidence costs cents, the passenger keeps the compensation, and every fact in the letter can be checked by the airline itself. For Telegraph, every claim is real, repeat demand for two Intents.

**05 How can someone try it?**
Open the live app (https://delayclaim.onrender.com) and press **Build my case** in Simulation mode, or switch to **Live testnet**. Developers: `npm install && npm start`, or follow the README's live-run steps (free test USDC, no ETH needed).

## 3. Demo flow (2–5 minutes)

Full scene-by-scene script with voiceover: [DEMO_SCRIPT.md](DEMO_SCRIPT.md).

1. **Problem** (20s): a delayed passenger; the airline says "weather".
2. **Telegraph request** (40s): Live testnet run. Show the stepper, the evidence ledger filling with paid receipts, provider ranks and prices.
3. **Intelligence and provider evidence** (40s): consensus dots; point out an *inconclusive* answer and explain why it doesn't vote. Click **Verify ↗** on one receipt.
4. **Observed cost** (15s): spend meter, e.g. $0.05 of $0.10 budget against €250 at stake.
4b. **Flight watch** (30s): press Watch flight. The gauge climbs 35 → 95 → 150 → 195 min, then the agent automatically starts the full investigation. Mention a real live watch ran on testnet (2 checks, $0.02).
5. **Completed result** (40s): the verdict, the weather rebuttal (Simulation "Airline blames weather" scenario if no live weather case), the letter and its appendix.
6. **How to try it** (20s): live URL, repo, README.

Say clearly which parts are live testnet and which are simulation.

## 4. Evidence to attach

- Receipt hashes and signal hashes from live runs (`claims/*.json`, plus the table in the README).
- Wallet: `0x8d852189b649026aFab3665fA02BBe016e526519` on Base Sepolia (test USDC only).
- `npm test` output (29 passing).
- Links to the public updates below.

## Public updates posted

- Nov 29: https://x.com/DeeExchang17812/status/2127175463256625380 (long post + 2:05 demo video)
- Dec 2: https://x.com/DeeExchang17812/status/2128034781891793227 (results so far, two-source rule, verify-receipts invitation)
- Demo video on YouTube: https://youtu.be/sMfXG3zi3aA
- Mission 15 GitHub thread: /claim accepted and /submit moved to review on Dec 1, https://github.com/telegraphprotocol/bounties/issues/203#issuecomment-7318238462
- Mission 15 /progress recorded on Dec 2 (results run + use case #44): https://github.com/telegraphprotocol/bounties/issues/203#issuecomment-7339226994
- Anjoman app listing: submitted for review on Nov 30 (anjoman.ai/dashboard/apps/mine)

## 5. Showcase permission

TODO: decide what text, images and recordings Telegraph may share, and whether buyer introductions are welcome.
