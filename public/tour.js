// Narrated tour for recording the demo video.
// Open https://delayclaim.onrender.com/?tour=1, start your screen recorder (Windows: Win+Alt+R), press Start.
// Uses the browser's built-in voices (Microsoft Edge's "Natural" voices sound best). Add &live=0 to skip the live run.
// Relies on globals from index.html: $, config, today, hints.
(function tour() {
  const qs = new URLSearchParams(location.search);
  if (!qs.has("tour")) return;
  const wantLive = qs.get("live") !== "0";
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let stopped = false;

  const cap = document.createElement("div"); cap.className = "tour-cap"; document.body.append(cap);
  const cur = document.createElement("div"); cur.className = "tour-cursor"; document.body.append(cur);

  function pickVoice() {
    const vs = speechSynthesis.getVoices().filter((v) => /^en/i.test(v.lang));
    return vs.find((v) => /natural/i.test(v.name) && /(aria|jenny|guy|ryan|sonia|andrew|emma)/i.test(v.name))
      || vs.find((v) => /natural/i.test(v.name))
      || vs.find((v) => /Google UK English Female|Google US English/i.test(v.name))
      || vs.find((v) => /Zira|Samantha/i.test(v.name)) || vs[0];
  }
  let voice = pickVoice();
  speechSynthesis.onvoiceschanged = () => (voice = pickVoice());

  function say(text) {
    return new Promise((resolve) => {
      if (stopped) return resolve();
      const u = new SpeechSynthesisUtterance(text);
      if (voice) u.voice = voice;
      u.rate = 1.02;
      const fallback = setTimeout(resolve, 900 + text.length * 70); // in case 'end' never fires
      u.onend = () => { clearTimeout(fallback); setTimeout(resolve, 250); };
      speechSynthesis.speak(u);
    });
  }
  function caption(html) { cap.classList.remove("show"); setTimeout(() => { cap.innerHTML = html; cap.classList.add("show"); }, 180); }
  // Events can arrive while the narrator is still talking, so keep every event since the last action.
  let seen = [];
  addEventListener("dc", (ev) => seen.push(ev.detail));
  const waitFor = (type, ms = 90000) => new Promise((resolve) => {
    const hit = seen.find((e) => e.type === type || e.type === "error");
    if (hit) return resolve(hit);
    const h = (ev) => { if (ev.detail.type === type || ev.detail.type === "error") { clearTimeout(t); removeEventListener("dc", h); resolve(ev.detail); } };
    const t = setTimeout(() => { removeEventListener("dc", h); resolve(null); }, ms);
    addEventListener("dc", h);
  });
  async function show(el, block = "center") { if (!el || stopped) return; el.scrollIntoView({ behavior: "smooth", block }); await sleep(900); }
  async function focus(el, ms = 1800) { if (!el) return; el.classList.add("tour-focus"); await sleep(ms); el.classList.remove("tour-focus"); }
  async function click(el) {
    if (!el || stopped) return;
    await show(el);
    const r = el.getBoundingClientRect();
    cur.style.display = "block"; cur.style.left = r.left + r.width / 2 + "px"; cur.style.top = r.top + r.height / 2 + "px";
    await sleep(750);
    cur.classList.remove("click"); void cur.offsetWidth; cur.classList.add("click");
    await sleep(200); seen = []; el.click(); await sleep(300);
  }
  function fill(f, from, to, dateIso) { $("flight").value = f; $("from").value = from; $("to").value = to; if (dateIso) $("date").value = dateIso; $("euCarrier").checked = false; hints(); }

  async function run() {
    document.body.classList.add("touring");
    scrollTo({ top: 0 });

    // 1 · The problem
    caption("<b>DelayClaim</b> · flight-delay claims backed by evidence bought on Telegraph");
    await say("If your flight from Europe lands three hours late, the airline can owe you up to six hundred euros. But proving the delay is tedious, and airlines often blame the weather. DelayClaim is an agent that buys the proof, for a few cents.");

    // 2 · A real live run on testnet
    if (wantLive && config.live) {
      await show($("console"), "start");
      await click($("modeLive"));
      fill("BA117", "LHR", "JFK", today);
      caption("<b>Live run</b> · Telegraph testnet · each answer paid with x402");
      await click($("go"));
      await say("This is a real run on Telegraph's testnet. The agent prices the case, sets its own evidence budget, then buys reports from four ranked providers, paying each one with x402.");
      await waitFor("consensus", 100000);
      await show($("log"), "start");
      caption("<b>Real answers</b> · providers that can't see the flight don't get a vote");
      await say("Some providers say on time, but admit they can't actually see this flight. DelayClaim marks those inconclusive instead of trusting them. And every card carries a receipt anyone can verify.");
      await waitFor("result", 60000);
      await sleep(600);
    }

    // 3 · The weather excuse (simulation, labelled)
    await show($("console"), "start");
    await click($("modeSim"));
    $("scenario").value = "weather-excuse";
    fill("BA117", "LHR", "JFK", "2026-11-28");
    caption("<b>Simulation</b> (clearly labelled) · the airline blames the weather");
    await click($("go"));
    await say("Now a simulated case, so you can see the whole story. Four providers report the delay, and three of them agree: about two hundred and fourteen minutes late.");
    await waitFor("weather", 60000);
    await show($("verdict"));
    caption("<b>Excuse tested</b> · calm weather at both airports · <b>£260</b> owed");
    focus($("wx"), 2600);
    await say("The airline blamed the weather, so the agent bought independent weather data for both airports. It was calm. Under UK rules, the passenger is owed two hundred and sixty pounds.");
    await waitFor("result", 30000);
    await show($("letterWrap"), "start");
    caption("<b>Claim letter drafted</b> · every purchase and receipt attached");
    await say("Here's the claim letter, ready to send, with every purchase, provider and receipt in the appendix. Total evidence cost: six cents.");

    // 4 · Flight watch
    await show($("console"), "start");
    caption("<b>Flight watch</b> · one-cent checks until the delay crosses 3 hours");
    await click($("watchBtn"));
    await show($("watchPanel"));
    await say("Watch mode checks the flight for one cent at a time. The gauge shows the delay climbing toward three hours.");
    await waitFor("watch-trigger", 60000);
    caption("<b>Threshold crossed</b> · the full investigation starts on its own");
    await say("The moment it crosses the threshold, the agent starts the full investigation by itself.");
    await waitFor("result", 60000);

    // 5 · Close
    scrollTo({ top: 0, behavior: "smooth" });
    caption("Try it · <b>delayclaim.onrender.com</b> · github.com/Alafedoyinsola/delayclaim");
    await say("Watching is cheap. Investigating is thorough. Try DelayClaim at delay claim dot on render dot com. Built for the Telegraph hackathon, on testnet.");
    await sleep(2500);
    cap.classList.remove("show"); cur.style.display = "none";
    document.body.classList.remove("touring");
  }

  const start = document.createElement("div"); start.className = "tour-start";
  start.innerHTML = `<div class="box"><h3>Narrated demo</h3>
    <p>Start your screen recorder now (Windows: <b>Win + Alt + R</b>), then press Start. The tour takes about 2–3 minutes.${wantLive ? " It includes one real testnet run (about $0.06 of test USDC)." : ""}</p>
    <button class="btn btn-primary btn-lg" id="tourGo" type="button">Start narrated demo</button>
    <small>Press Esc to stop at any time. Best voice: Microsoft Edge.</small></div>`;
  document.body.append(start);
  $("tourGo").onclick = () => { start.remove(); run(); };
  addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    stopped = true; speechSynthesis.cancel(); cap.classList.remove("show"); cur.style.display = "none"; document.body.classList.remove("touring");
  });
})();
