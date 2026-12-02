// Web demo: serves the page and streams the agent's work live with Server-Sent Events.
//   npm start  ->  http://localhost:3000
//
// Safety for a public demo that spends from a real (testnet) wallet:
//   - hard cap on total spend per server process (DEMO_MAX_TOTAL_USD, default $1.00)
//   - each visitor IP gets a few real runs per hour; simulation is unlimited
//   - the private key never leaves the server

import "dotenv/config";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import * as telegraph from "./telegraph.js";
import { createSimulator } from "./simulate.js";
import { runClaim, validateTrip } from "./agent.js";
import { watchFlight } from "./watch.js";
import { AIRPORTS } from "./airports.js";
import { CASES, caseById } from "./sla/cases.js";
import { runSlaClaim } from "./sla/agent.js";

const PORT = Number(process.env.PORT) || 3000;
const MAX_TOTAL = Number(process.env.DEMO_MAX_TOTAL_USD || 1);
const RUNS_PER_HOUR = Number(process.env.DEMO_RUNS_PER_IP_HOUR || 5);
const HAS_WALLET = Boolean(process.env.EVM_PRIVATE_KEY);
const page = fileURLToPath(new URL("../public/index.html", import.meta.url));
const tourScript = fileURLToPath(new URL("../public/tour.js", import.meta.url));
const slaPage = fileURLToPath(new URL("../public/sla.html", import.meta.url));

let totalSpent = 0;
const runsByIp = new Map(); // ip -> [timestamps]

function allowRealRun(ip) {
  const hourAgo = Date.now() - 3600_000;
  const recent = (runsByIp.get(ip) || []).filter((t) => t > hourAgo);
  if (recent.length >= RUNS_PER_HOUR) return false;
  recent.push(Date.now());
  runsByIp.set(ip, recent);
  return true;
}

// ---- Use case #44: service-credit assurance ----
async function handleSla(req, res, url) {
  const q = Object.fromEntries(url.searchParams);
  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
  const send = (e) => res.write(`data: ${JSON.stringify(e)}\n\n`);
  const kase = caseById(q.case);
  if (!kase) { send({ type: "error", text: "Unknown scenario." }); return res.end(); }
  const live = q.mode === "live";
  if (live) {
    const ip = req.headers["cf-connecting-ip"] || req.headers["x-forwarded-for"]?.split(",")[0] || req.socket.remoteAddress;
    const why = !HAS_WALLET ? "This server has no wallet configured." : totalSpent >= MAX_TOTAL ? `Demo spend cap of $${MAX_TOTAL.toFixed(2)} reached.` : !allowRealRun(ip) ? `Limit of ${RUNS_PER_HOUR} live runs per hour reached.` : null;
    if (why) { send({ type: "error", text: `${why} Use simulated providers, or run it yourself from the GitHub repo.` }); return res.end(); }
  }
  const abort = new AbortController();
  res.on("close", () => abort.abort());
  try {
    const result = await runSlaClaim(kase, { provider: live ? telegraph : createSimulator(), privateKey: process.env.EVM_PRIVATE_KEY, emit: (e) => !abort.signal.aborted && send(e) });
    if (live) totalSpent += result.spent;
    send({ type: "result", result });
  } catch (e) { send({ type: "error", text: e.message }); }
  res.end();
}

async function handleClaim(req, res, url, watch = false) {
  const q = Object.fromEntries(url.searchParams);
  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
  const send = (e) => res.write(`data: ${JSON.stringify(e)}\n\n`);

  const { trip, errors } = validateTrip({ ...q, euCarrier: q.euCarrier === "1" });
  if (errors.length) {
    send({ type: "error", text: errors.join(" ") });
    return res.end();
  }

  let simulate = q.mode !== "live";
  if (!simulate) {
    const ip = req.headers["cf-connecting-ip"] || req.headers["x-forwarded-for"]?.split(",")[0] || req.socket.remoteAddress;
    const why = !HAS_WALLET ? "This server has no wallet configured."
      : totalSpent >= MAX_TOTAL ? `Demo spend cap of $${MAX_TOTAL.toFixed(2)} reached.`
      : !allowRealRun(ip) ? `Limit of ${RUNS_PER_HOUR} live runs per hour reached.` : null;
    if (why) {
      send({ type: "error", text: `${why} Switch to Simulation, or run it yourself from the GitHub repo.` });
      return res.end();
    }
  }

  const provider = simulate ? createSimulator(q.scenario) : telegraph;
  send({ type: "mode", simulated: simulate });

  // Stop watching (and spending) as soon as the visitor closes the page.
  const abort = new AbortController();
  res.on("close", () => abort.abort());
  // Keep the connection alive through proxies while waiting between watch checks.
  const ping = setInterval(() => res.write(": ping\n\n"), 20_000);

  try {
    const opts = { provider, privateKey: process.env.EVM_PRIVATE_KEY, emit: (e) => !abort.signal.aborted && send(e) };
    let result;
    if (watch) {
      const clamp = (v, lo, hi, d) => Math.min(hi, Math.max(lo, Number(v) || d));
      result = await watchFlight(trip, {
        ...opts,
        signal: abort.signal,
        intervalMs: 1000 * (simulate ? clamp(q.every, 2, 10, 3) : clamp(q.every, 60, 1800, 300)),
        maxChecks: clamp(q.maxChecks, 1, simulate ? 8 : 6, 6),
        thresholdMinutes: clamp(q.threshold, 60, 600, 180),
      });
      if (!simulate) totalSpent += (result.watchSpent || 0) + (result.spent || 0);
    } else {
      result = await runClaim(trip, opts);
      if (!simulate) totalSpent += result.spent;
    }
    send({ type: "result", result });
  } catch (e) {
    send({ type: "error", text: e.message });
  }
  clearInterval(ping);
  res.end();
}

createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (url.pathname === "/" && req.method === "GET") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return res.end(await readFile(page));
    }
    if ((url.pathname === "/sla" || url.pathname === "/networks") && req.method === "GET") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return res.end(await readFile(slaPage));
    }
    if (url.pathname === "/api/sla/cases") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ live: HAS_WALLET, node: telegraph.NODE, cases: CASES }));
    }
    if (url.pathname === "/api/sla" && req.method === "GET") return handleSla(req, res, url);
    if (url.pathname === "/tour.js" && req.method === "GET") {
      res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8" });
      return res.end(await readFile(tourScript));
    }
    if (url.pathname === "/api/config") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({
        live: HAS_WALLET, node: telegraph.NODE, network: telegraph.NETWORK,
        airports: Object.entries(AIRPORTS).map(([code, a]) => ({ code, name: a.name, region: a.region })),
      }));
    }
    if (url.pathname === "/api/claim" && req.method === "GET") return handleClaim(req, res, url);
    if (url.pathname === "/api/watch" && req.method === "GET") return handleClaim(req, res, url, true);
    res.writeHead(404).end("Not found");
  } catch (e) {
    res.writeHead(500).end("Server error");
  }
}).listen(PORT, () => console.log(`DelayClaim demo on http://localhost:${PORT}  (live payments: ${HAS_WALLET ? "enabled" : "disabled, no wallet"})`));
