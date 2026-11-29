// Creates a throwaway TESTNET wallet and saves its key to .env (which git ignores).
// Prints only the public address, which is what you paste into the faucet.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const envText = existsSync(".env") ? readFileSync(".env", "utf8") : "";
const existing = envText.match(/^EVM_PRIVATE_KEY=(0x[0-9a-fA-F]{64})\s*$/m);

if (existing) {
  console.log(`A wallet already exists in .env. Address: ${privateKeyToAccount(existing[1]).address}`);
  process.exit(0);
}

const key = generatePrivateKey();
const template = existsSync(".env.example") ? readFileSync(".env.example", "utf8") : "EVM_PRIVATE_KEY=0x...\n";
writeFileSync(".env", template.replace(/^EVM_PRIVATE_KEY=.*$/m, `EVM_PRIVATE_KEY=${key}`));

console.log(`New testnet wallet saved to .env
Address: ${privateKeyToAccount(key).address}

Next: get free test USDC on **Base Sepolia** for this address at https://faucet.circle.com
(no ETH needed: x402 payments are signed, the facilitator pays gas).`);
