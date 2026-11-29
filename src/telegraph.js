// Telegraph client: buys one Intent answer over x402 and returns the answer plus its receipt.
//
// How a paid request works (x402):
//   1. We POST the request with no payment  -> node answers 402 + a price challenge.
//   2. The x402 library signs a USDC transfer for exactly that price (no gas needed from us).
//   3. The library retries the same request with the signed payment -> node answers 200 + receipt.
// wrapFetchWithPaymentFromConfig does steps 1-3 for us inside one fetch() call.

import { wrapFetchWithPaymentFromConfig } from "@x402/fetch";
import { ExactEvmScheme } from "@x402/evm";
import { privateKeyToAccount } from "viem/accounts";

export const NODE = process.env.TELEGRAPH_NODE || "https://devnode.telegraphprotocol.com";

// Base Sepolia testnet + Circle's test USDC. Paying with "exact" here is gasless for us:
// we only sign an authorization, the facilitator submits the transaction.
export const NETWORK = "eip155:84532";
export const USDC_ASSET = "0x036CbD53842c5426634e7929541eC2318f3dCF7e";

// Safety: never pay more than this per request (6-decimal units, 50000 = $0.05).
const MAX_PAYMENT = process.env.MAX_PAYMENT_UUSDC || "50000";

function decodeB64Json(value) {
  if (!value) return null;
  try {
    return JSON.parse(Buffer.from(value, "base64").toString("utf8"));
  } catch {
    return null;
  }
}

/** Ask without paying: returns the price quote from the 402 challenge. Costs nothing. */
export async function quote(intent, params) {
  const res = await fetch(`${NODE}/engine/v1/ask`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ intent, params }),
  });
  const body = await res.json().catch(() => ({}));
  if (res.status !== 402) {
    throw new Error(`Expected a 402 price quote, got ${res.status}: ${JSON.stringify(body)}`);
  }
  const challenge = decodeB64Json(res.headers.get("payment-required"));
  const offer = challenge?.accepts?.find((a) => a.network === NETWORK);
  return {
    network: NETWORK,
    amount_uusdc: offer?.amount ?? null,
    price_usd: offer ? Number(offer.amount) / 1e6 : null,
    payTo: offer?.payTo ?? null,
  };
}

/** Buy one answer for `intent`. Returns { answer, receipt, settlement }. */
export async function buy(intent, params, privateKey) {
  if (!privateKey) throw new Error("No EVM_PRIVATE_KEY set. Run `npm run wallet` first, or use --dry-run.");
  const account = privateKeyToAccount(privateKey);

  const payingFetch = wrapFetchWithPaymentFromConfig(fetch, {
    schemes: [{ network: NETWORK, client: new ExactEvmScheme(account) }],
    spendControls: {
      allowedAssets: [{ network: NETWORK, asset: USDC_ASSET, maxAmountPerPayment: MAX_PAYMENT }],
    },
  });

  const res = await payingFetch(`${NODE}/engine/v1/ask`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ intent, params }),
  });

  const answer = await res.json().catch(() => ({}));
  if (res.status !== 200) {
    const hint =
      res.status === 402
        ? " (payment was not accepted: is the wallet funded with Base Sepolia test USDC?)"
        : "";
    throw new Error(`Telegraph request failed with ${res.status}${hint}: ${JSON.stringify(answer)}`);
  }

  return {
    answer,
    receipt: decodeB64Json(res.headers.get("x-telegraph-receipt")),
    settlement: decodeB64Json(res.headers.get("payment-response")),
  };
}

/** Independently look up a paid call on the node by its signal hash. */
export async function lookupSignal(signalHash) {
  const res = await fetch(`${NODE}/engine/v1/signal/${signalHash}`);
  if (!res.ok) return null;
  return res.json();
}
