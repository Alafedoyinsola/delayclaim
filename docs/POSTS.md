# Public updates (Section 6 growth points)

The rules want at least three original updates on **separate dates**, useful to a developer who has never heard of Telegraph, with honest results and limitations. Tag **@Telegraphprotoc** on X and **disclose hackathon participation**.

Post on X and LinkedIn; share the technical ones in the Telegraph Discord too. Attach a screen recording or screenshot to each.

---

## Update 1: Nov 29 (today): the problem and the idea

> Building DelayClaim for the @Telegraphprotoc Hackathon S2 (Mission 15, Consumer Automation) 🛫
>
> If your flight from the EU/UK lands 3h+ late, you may be owed €250–600. Airlines often refuse with "it was the weather."
>
> So I'm building an agent that:
> • pays several competing data providers on Telegraph for proof of the delay
> • buys independent weather data to test the excuse
> • drafts the claim with every receipt attached
>
> First live run on testnet done: 6 paid requests, $0.06 total. And a surprise I'll share tomorrow 👀
>
> #buildinpublic · Hackathon entry, prizes involved.

*Attach: screenshot of the site hero or the evidence ledger.*

---

## Update 2: Nov 30: what the live network taught me (technical)

> What I learned paying real Telegraph providers for flight data 🧵
>
> 1/ My agent asked 4 ranked providers about BA117 on Nov 28. Three said "not disrupted."
>
> 2/ But read the fine print: two of them said things like "cannot be confirmed for that date" and "airline-side delays would not show in these sources." They read *live* feeds and couldn't see a past flight.
>
> 3/ A naive integration reports "3 sources agree: on time, strong evidence." That's wrong.
>
> 4/ Fix: classify every answer as disrupted / not disrupted / inconclusive / unusable. Answers that admit they can't see the flight don't vote. Same run now reads "1 usable source, weak evidence." Honest.
>
> 5/ Other things the agent does: sets an evidence budget at ~0.02% of the claim value, stops early when more proof can't change the outcome, and asks specific providers by ID via `POST /engine/v1/ask/{minerId}` with x402.
>
> 6/ Code + how to run it yourself (free test USDC, no ETH needed): https://github.com/Alafedoyinsola/delayclaim
> Try it: https://delayclaim.onrender.com
>
> If you build on @Telegraphprotoc, I'd love for you to run it and open an issue with what your providers return. Hackathon entry.

*Attach: screen recording of a live run, showing an "Inconclusive" chip.*

---

## Update 3: Dec 1: the result and an invitation

> DelayClaim is submitted to the @Telegraphprotoc Hackathon S2 ✅
>
> Enter a flight → the agent buys evidence from competing providers, cross-checks them, tests the weather excuse, and drafts your EU261/UK261 claim with receipts anyone can verify.
>
> ▶ Demo: <video link>
> 🌐 Try it: https://delayclaim.onrender.com
> 💻 Code + tutorial: https://github.com/Alafedoyinsola/delayclaim
>
> Honest status: testnet only; many providers can't see past flights yet, so check on the day of the disruption.
>
> Developers: fork it, swap the Intent, and you have an evidence-buying agent for any claim type. Issues and PRs welcome. Hackathon entry.

*Attach: the 2–5 min demo video.*

---

## Extras that score (Section 6)

- **Tutorial (2 pts):** a short article "Build an agent that buys evidence through Telegraph in 100 lines", walking through `src/telegraph.js` (quote → x402 → receipt → verify). Can be a GitHub README section, dev.to post or Medium.
- **Developer activation (up to 4 pts):** in the Telegraph Discord, ask 2–3 builders to run `npm run claim -- ... --dry-run` or a live run and open a GitHub issue with their signal hashes. A real outside reproduction counts as strong evidence.
- **Answer questions** on your posts and in Discord (1 pt).
- **Never** buy engagement, swap likes or invent users: it's explicitly disqualifying.
