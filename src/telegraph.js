// Telegraph client: discovers ranked providers, quotes prices, buys answers over x402, returns receipts.
//
// How a paid request works (x402):
//   1. We POST the request with no payment  -> node answers 402 + a price challenge.
//   2. The x402 library signs a USDC transfer for exactly that price (no gas needed from us).
//   3. The library retries the same request with the signed payment -> node answers 200 + receipt.
// wrapFetchWithPaymentFromConfig does steps 1-3 for us inside one fetch() call.
//
// Two ways to ask:
//   POST /engine/v1/ask            Telegraph picks the top-ranked provider for us.
//   POST /engine/v1/ask/{minerId}  We pick the provider. Used for multi-source consensus.

import { wrapFetchWithPaymentFromConfig } from "@x402/fetch";
import { ExactEvmScheme } from "@x402/evm";
import { privateKeyToAccount } from "viem/accounts";

export const NODE = process.env.TELEGRAPH_NODE || "https://devnode.telegraphprotocol.com";

// Base Sepolia testnet + Circle's test USDC. Paying with "exact" here is gasless for us:
// we only sign an authorization, the facilitator submits the transaction.
export const NETWORK = "eip155:84532";
export const USDC_ASSET = "0x036CbD53842c5426634e7929541eC2318f3dCF7e";

// Safety: never pay more than this per single request (6-decimal units, 50000 = $0.05).
const MAX_PAYMENT = process.env.MAX_PAYMENT_UUSDC || "50000";
const TIMEOUT_MS = 45_000;

const askUrl = (minerId) => `${NODE}/engine/v1/ask${minerId ? `/${minerId}` : ""}`;

function decodeB64Json(value) {
  if (!value) return null;
  try {
    return JSON.parse(Buffer.from(value, "base64").toString("utf8"));
  } catch {
    return null;
  }
}

async function getJson(path) {
  const res = await fetch(`${NODE}${path}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`GET ${path} -> ${res.status}`);
  return res.json();
}

/**
 * Providers that serve `intent`, best-ranked first (from the last scored epoch's leaderboard).
 * Unranked providers come after ranked ones. Free.
 */
export async function rankedMiners(intent) {
  const [{ miners = [] }, board] = await Promise.all([
    getJson(`/engine/v1/intents/${intent}/miners`),
    getJson(`/leaderboard/miners`).catch(() => ({ intents: {} })),
  ]);
  const ranks = new Map((board.intents?.[intent] || []).map((r) => [r.miner_slug, r]));
  return miners
    .filter((m) => m.compatible !== false)
    .map((m) => ({
      id: m.id,
      slug: m.slug,
      name: m.name,
      rank: ranks.get(m.slug)?.rank ?? null,
      score: ranks.get(m.slug)?.score ?? null,
    }))
    .sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9));
}

/** Ask without paying: returns the price from the 402 challenge, or null if that provider is unavailable. Free. */
export async function quote(intent, params, minerId) {
  const res = await fetch(askUrl(minerId), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ intent, params }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status !== 402) {
    if (minerId) return null; // provider down or refusing: skip it without paying
    const body = await res.text();
    throw new Error(`Expected a 402 price quote, got ${res.status}: ${body.slice(0, 300)}`);
  }
  const challenge = decodeB64Json(res.headers.get("payment-required"));
  const offer = challenge?.accepts?.find((x) => x.network === NETWORK && x.scheme === "exact");
  if (!offer) return null;
  return { network: NETWORK, amount_uusdc: Number(offer.amount), price_usd: Number(offer.amount) / 1e6 };
}

let cachedFetch = null;
function payingFetch(privateKey) {
  if (!privateKey) throw new Error("No EVM_PRIVATE_KEY set. Run `npm run wallet` first, or use --dry-run / --simulate.");
  if (!cachedFetch) {
    const account = privateKeyToAccount(privateKey);
    cachedFetch = wrapFetchWithPaymentFromConfig(fetch, {
      schemes: [{ network: NETWORK, client: new ExactEvmScheme(account) }],
      spendControls: {
        allowedAssets: [{ network: NETWORK, asset: USDC_ASSET, maxAmountPerPayment: MAX_PAYMENT }],
      },
    });
  }
  return cachedFetch;
}

/** Buy one answer. Returns { answer, receipt, settlement }. Throws on failure. */
export async function buy(intent, params, privateKey, minerId) {
  const res = await payingFetch(privateKey)(askUrl(minerId), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ intent, params }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const answer = await res.json().catch(() => ({}));
  if (res.status !== 200) {
    const hint = res.status === 402 ? " (payment not accepted: is the wallet funded with Base Sepolia test USDC?)" : "";
    throw new Error(`Telegraph request failed with ${res.status}${hint}: ${JSON.stringify(answer).slice(0, 300)}`);
  }
  return {
    answer,
    receipt: decodeB64Json(res.headers.get("x-telegraph-receipt")),
    settlement: decodeB64Json(res.headers.get("payment-response")),
  };
}

/** Independently look up a paid call on the node by its signal hash. Free. */
export async function lookupSignal(signalHash) {
  try {
    return await getJson(`/engine/v1/signal/${signalHash}`);
  } catch {
    return null;
  }
}

export const verifyUrl = (signalHash) => `${NODE}/engine/v1/signal/${signalHash}`;
