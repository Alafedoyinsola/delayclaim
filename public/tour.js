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
    // A natural-sounding male voice first (Edge's online "Natural" voices), then other male voices.
    const male = /(Andrew|Guy|Christopher|Eric|Brian|Roger|Steffan|Davis|Tony|Jason|Ryan|Thomas|William|Liam|Connor|Mitchell)/i;
    const pref = qs.get("voice");
    return (pref && vs.find((v) => v.name.toLowerCase().includes(pref.toLowerCase())))
      || vs.find((v) => /natural/i.test(v.name) && /Andrew/i.test(v.name))
      || vs.find((v) => /natural/i.test(v.name) && male.test(v.name))
      || vs.find((v) => /Google UK English Male/i.test(v.name))
      || vs.find((v) => /\bMark\b|\bDavid\b|\bDaniel\b|\bAlex\b/i.test(v.name))
      || vs[0];
  }
  let voice = pickVoice();
  speechSynthesis.onvoiceschanged = () => (voice = pickVoice());

  function say(text) {
    return new Promise((resolve) => {
      if (stopped) return resolve();
      const u = new SpeechSynthesisUtterance(text);
      if (voice) u.voice = voice;
      u.rate = 1.1;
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
    caption("<b>The problem</b> · delayed passengers are owed money, but rarely get it");
    await say("Here's a problem millions of travellers have. If your flight from Europe or the UK lands more than three hours late, or is cancelled at short notice, the law says the airline owes you compensation. Up to six hundred euros, or five hundred and twenty pounds, per passenger.");
    caption("Proving the delay is tedious · airlines often refuse with <b>“it was the weather”</b>");
    await say("But most people never claim. Proving the delay is tedious, and airlines often refuse by saying it was the weather, which the rules count as an extraordinary circumstance. Claim companies will chase it for you, but they keep a share of your money, and you just have to trust their data.");

    // 2 · The solution and who it is for
    caption("<b>DelayClaim</b> · an agent that buys independent proof and writes your claim");
    await say("So I built DelayClaim. It's an A.I. agent that buys independent, verifiable proof of your delay, tests the airline's excuse, and drafts your claim letter for you. The evidence costs a few cents, and you keep all of your compensation.");
    await show($("how"), "start");
    caption("<b>Who it's for</b> · travellers · frequent flyers · travel teams · consumer apps");
    await say("It's built for everyday travellers and frequent flyers, for companies that manage staff travel, and for travel and banking apps that want to offer automatic delay claims to their users.");

    // 3 · How it works
    caption("<b>How it works</b> · price the case → buy evidence → test the excuse → write the claim");
    focus(document.querySelector("#how .grid-4"), 4000);
    await say("It works in four steps. First it prices the case and sets its own budget. Then it buys flight reports from several competing providers. If the airline blames the weather, it buys weather data to test that. Finally it applies the E.U. and U.K. rules and writes the claim.");
    caption("Evidence comes from <b>Telegraph</b> · competing providers, ranked on measured performance");
    await say("The evidence comes from Telegraph, a network where independent data providers compete to answer specific questions, and are ranked on how well they perform. The agent pays each one per answer with x402.");

    // 4 · A real live run on testnet
    if (wantLive && config.live) {
      await show($("console"), "start");
      await click($("modeLive"));
      fill("BA117", "LHR", "JFK", today);
      caption("<b>Live run</b> · Telegraph testnet · each answer paid with x402");
      await click($("go"));
      await say("Let's run it for real on Telegraph's testnet. British Airways one-one-seven, London to New York, today. The agent works out what's at stake, sets an evidence budget of about point zero two percent of it, and buys reports from four ranked providers in parallel.");
      await waitFor("consensus", 100000);
      await show($("log"), "start");
      caption("<b>Real answers</b> · providers that can't see the flight don't get a vote");
      await say("Look at these real answers. Some providers say on time, but in the same answer admit they can't actually see this flight. A naive app would trust them. DelayClaim marks them inconclusive, so they don't get a vote, and it tells you honestly how strong the evidence is.");
      caption("Every answer has a <b>receipt</b> anyone can verify on the Telegraph node");
      await say("Every card is a real paid request with a receipt. Anyone, including the airline, can verify it on the Telegraph network.");
      await waitFor("result", 60000);
      await sleep(600);
    }

    // 5 · The weather excuse (simulation, labelled)
    await show($("console"), "start");
    await click($("modeSim"));
    $("scenario").value = "weather-excuse";
    fill("BA117", "LHR", "JFK", "2026-11-28");
    caption("<b>Simulation</b> (clearly labelled) · the airline blames the weather");
    await click($("go"));
    await say("Real flights aren't always delayed when you need a demo, so here's a simulated case, clearly labelled. Four providers report the delay. Three of them agree: about two hundred and fourteen minutes late. One disagrees, and you can see that too.");
    await waitFor("weather", 60000);
    await show($("verdict"));
    caption("<b>Excuse tested</b> · calm weather at both airports · <b>£260</b> owed");
    focus($("wx"), 3000);
    await say("The airline blamed the weather, so the agent bought independent weather observations for both airports. Partly cloudy, almost no rain. The excuse doesn't hold up. Under U.K. rules, this passenger is owed two hundred and sixty pounds. That's halved, because it's a long-haul flight delayed three to four hours.");
    await waitFor("result", 30000);
    await show($("letterWrap"), "start");
    caption("<b>Claim letter drafted</b> · cites the law · rebuts the excuse · receipts attached");
    await say("And here's the claim letter, ready to send. It cites the law, rebuts the excuse with data, and attaches every receipt. Total evidence cost: six cents.");

    // 6 · Flight watch
    await show($("console"), "start");
    caption("<b>Flight watch</b> · one-cent checks until the delay crosses 3 hours");
    await click($("watchBtn"));
    await show($("watchPanel"));
    await say("You don't even have to wait for the delay to end. Watch mode checks your flight for one cent at a time, while you're still at the airport. The gauge shows the delay climbing toward three hours.");
    await waitFor("watch-trigger", 60000);
    caption("<b>Threshold crossed</b> · the full investigation starts on its own");
    await say("The moment it crosses the threshold, the agent starts the full investigation by itself. Watching is cheap. Investigating is thorough.");
    await waitFor("result", 60000);

    // 7 · Why it is different
    await show($("why"), "start");
    caption("<b>Why it's different</b> · honest about uncertainty · spends like a professional · verifiable");
    await say("What makes DelayClaim different? It's honest about uncertainty. It spends like a professional, with a budget tied to what's at stake and an early stop when more proof can't change the outcome. And every fact is verifiable.");
    await show(document.querySelector(".compare"));
    caption("No commission · independent proof · receipts on every fact · seconds, not days");
    await say("Instead of giving a claim company a share of your payout, you pay a few cents for evidence, and get a draft claim in seconds.");

    // 8 · Honest limits
    await show($("faq"), "start");
    caption("<b>Honest limits</b> · testnet only · many providers only see live flights · not legal advice");
    await say("To be clear about the limits: this runs on Telegraph's testnet with test money. Many providers today only see live flights, which is exactly why watch mode checks on the day. And it's a prototype, not legal advice.");

    // 9 · Close
    scrollTo({ top: 0, behavior: "smooth" });
    caption("Try it · <b>delayclaim.onrender.com</b> · github.com/Alafedoyinsola/delayclaim");
    await say("DelayClaim is open source, and you can try it right now at delay claim dot on render dot com. The code is on GitHub. Built for the Telegraph Hackathon, Season Two, Mission fifteen. Thanks for watching.");
    await sleep(2500);
    cap.classList.remove("show"); cur.style.display = "none";
    document.body.classList.remove("touring");
    await stopRecording();
  }

  // ---- Built-in recorder: captures the screen + audio and saves the video when the tour ends ----
  let rec = null, chunks = [], stream = null;
  async function startRecording() {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: 30, width: { ideal: 1920 }, height: { ideal: 1080 } },
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      preferCurrentTab: true, selfBrowserSurface: "include", systemAudio: "include", surfaceSwitching: "exclude",
    });
    const types = ["video/mp4;codecs=avc1,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm"];
    const mimeType = types.find((t) => MediaRecorder.isTypeSupported(t)) || "";
    rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_000_000 });
    chunks = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.start(1000);
    stream.getVideoTracks()[0].addEventListener("ended", () => { stopped = true; speechSynthesis.cancel(); stopRecording(); });
    return stream.getAudioTracks().length > 0;
  }
  function stopRecording() {
    return new Promise((resolve) => {
      if (!rec || rec.state === "inactive") return resolve();
      rec.onstop = () => {
        const type = rec.mimeType || "video/webm";
        const blob = new Blob(chunks, { type });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `delayclaim-demo.${type.includes("mp4") ? "mp4" : "webm"}`;
        a.click();
        stream.getTracks().forEach((t) => t.stop());
        if (typeof toast === "function") toast("Demo video saved to your Downloads folder");
        resolve();
      };
      rec.stop();
    });
  }

  const start = document.createElement("div"); start.className = "tour-start";
  start.innerHTML = `<div class="box"><h3>Narrated demo</h3>
    <p>About 4 minutes, narrated, with captions.${wantLive ? " Includes one real testnet run (about $0.06 of test USDC)." : ""}</p>
    <p style="text-align:left;font-size:14px;margin-bottom:18px"><b>To record:</b> press <b>Record &amp; start</b>. In the browser's sharing window choose <b>Entire screen</b>, turn on <b>Share system audio</b>, then click <b>Share</b>. The video downloads by itself when the tour ends.</p>
    <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
      <button class="btn btn-primary btn-lg" id="tourRec" type="button">● Record &amp; start</button>
      <button class="btn btn-secondary btn-lg" id="tourGo" type="button">Start without recording</button>
    </div>
    <small id="tourVoice">Press Esc to stop at any time.</small></div>`;
  document.body.append(start);
  const voiceNote = () => { if ($("tourVoice")) $("tourVoice").textContent = `Voice: ${voice ? voice.name : "default"} · Press Esc to stop at any time.`; };
  voiceNote(); setTimeout(voiceNote, 800);
  $("tourGo").onclick = () => { start.remove(); run(); };
  $("tourRec").onclick = async () => {
    try {
      const hasAudio = await startRecording();
      start.remove();
      if (!hasAudio && typeof toast === "function") toast("Recording without sound: choose Entire screen + Share system audio to include the voice");
      await sleep(1200); // let the recorder settle before the first line
      run();
    } catch (e) {
      $("tourVoice").textContent = "Screen sharing was cancelled. Press Record & start to try again.";
    }
  };
  addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    stopped = true; speechSynthesis.cancel(); cap.classList.remove("show"); cur.style.display = "none"; document.body.classList.remove("touring");
  });
})();
