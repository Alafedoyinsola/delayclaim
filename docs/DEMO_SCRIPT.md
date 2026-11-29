# DelayClaim demo video script

**Target length: 3:30–4:00** (the rules allow 2–5 minutes). Screen recording plus your voice. No face cam needed.

The rules say the video must show **the real input, the result, and the Telegraph integration**, and be honest about what is testnet and what is simulated. This script does both: one **real live testnet run** with receipts you can verify, then **simulation** to show the full "weather excuse" and "flight watch" stories clearly labelled.

---

## Before you record (10 minutes)

- [ ] Open **https://delayclaim.onrender.com** once and wait for it to load. The free server sleeps; this wakes it.
- [ ] Do one **practice Live testnet run** off camera, so providers and the page are warm.
- [ ] Close other tabs, notifications and chat apps. Turn on Do Not Disturb.
- [ ] Browser zoom **110–125%** so text is readable in the video. Window at least 1280 px wide.
- [ ] Open a second tab with the **GitHub repo**: https://github.com/Alafedoyinsola/delayclaim
- [ ] Recorder ready:
  - **Windows:** press `Win + Alt + R` (Xbox Game Bar) to start/stop recording the current window, or use **OBS Studio** (free) for more control.
  - Record at 1080p. Do a 10-second test and check your microphone level.
- [ ] Read the script aloud once. Speak slower than feels natural.

> Tip: record each scene separately and join them afterwards (Clipchamp is built into Windows 11 and is free). A mistake then only costs one scene.

---

## Scene 1: The problem (0:00–0:25)

**On screen:** the site's hero section, slowly scroll a little.

**Say:**
> "If your flight from Europe lands more than three hours late, the law says you can be owed up to 600 euros. But proving it is tedious, and airlines often refuse by saying 'it was the weather'.
> This is DelayClaim, built for the Telegraph Hackathon, Mission 15. It's an agent that buys independent proof of your delay, tests the airline's excuse, and drafts your claim, with a receipt for every fact."

---

## Scene 2: A real live run on Telegraph testnet (0:25–1:25)

**On screen:** click **Start a claim**. In the console, switch to **Live testnet**. Use **today's date** and a real flight, for example BA117 LHR → JFK. Click **Build my case**.

**Say, while it runs:**
> "This is a live run on Telegraph's testnet, paying real test USDC with x402.
> First the agent works out what's at stake (up to 520 pounds on this route) and sets its own evidence budget: about 0.02 percent of the claim, capped at 10 cents.
> Now it reads Telegraph's leaderboard and buys a first report from the top-ranked provider. Each card is a paid request with its price and a receipt.
> Then it asks three more independent providers in parallel."

**When the results arrive, point at the chips:**
> "Here's something we learned on the real network. Some providers say 'not disrupted', but in the same answer admit they can't actually see this flight. They only read live feeds. A naive app would count those as 'on time'. DelayClaim marks them **inconclusive** and doesn't let them vote. So the evidence strength is honest."

**Click one "Verify ↗" link** (it opens the signal record on the Telegraph node):
> "And every answer can be verified by anyone: here's the signal record on Telegraph's node for that exact request."

> If a provider fails during the take, that's fine: point out that the agent records it and skips that provider for the next 6 hours, so it isn't charged twice.

---

## Scene 3: The weather excuse (1:25–2:30)

**On screen:** switch to **Simulation**. Scenario **"Airline blames weather"**. Click **Build my case**. The yellow banner says it's simulated; leave it visible.

**Say:**
> "Real flights aren't always delayed when you need them for a demo, so I'll switch to simulation, clearly labelled, to show the whole story.
> Four providers report the delay; three of four agree it was about 214 minutes. Strong evidence.
> The airline blamed the weather. So the agent buys independent weather observations for both airports... partly cloudy, almost no rain. The excuse doesn't hold up.
> The verdict: 260 pounds under UK261, halved because it's a long-haul flight delayed between three and four hours. The agent knows those rules."

**Scroll to the letter:**
> "And here's the claim letter, ready to send: it cites the regulation, rebuts the weather excuse with the data, and attaches every purchase, its provider, cost and receipt in an appendix. Total evidence cost: 6 cents."

---

## Scene 4: Flight watch (2:30–3:15)

**On screen:** scroll back to the console. Click **Watch flight**.

**Say:**
> "Mission 15 asks for an agent that acts the moment a delay crosses the compensation threshold. That's Watch mode.
> Every few minutes it buys one status check for one cent. The gauge shows the delay climbing: 35 minutes... 95... 150... 195. The moment it crosses three hours, the agent automatically starts the full investigation you just saw.
> Watching is cheap; investigating is thorough. I also ran this live on testnet: two real checks, two cents, flight on time, so it correctly stopped."

---

## Scene 5: How to try it (3:15–3:45)

**On screen:** the GitHub README, scroll past the quick-start and the "Evidence from the live network" table.

**Say:**
> "Everything is open source. The README has the live link, a one-command simulation, and a live testnet run that needs only free test USDC, with no ETH, because x402 payments are signed authorizations.
> It also lists the real receipts from our live runs and the honest limitations: it's testnet, and many providers can't see past flights yet.
> Try it at delayclaim.onrender.com. If you build on Telegraph, run it and open an issue with what your providers return. Thanks for watching."

---

## After recording

- [ ] Trim the start and end, keep it under 5:00.
- [ ] Add captions if you can (Clipchamp: Captions → auto-generate). Many viewers watch muted.
- [ ] Upload to **YouTube as Unlisted** (or Public) and copy the link.
- [ ] Put the link in `docs/SUBMISSION.md`, the README, and **Update 3** in `docs/POSTS.md`.
- [ ] Use a 20–40 second clip of Scene 4 (the gauge) for your **Update 2** post.

## Honesty checklist (the rules check this)

- Say **"testnet"** whenever you show a live run.
- Keep the **Simulation banner visible** whenever simulated data is on screen, and say it out loud.
- Don't claim real users or real compensation paid.
