import { randomBytes } from "node:crypto";
import { type ZcashRpc, bytesToHex } from "../src/index.js";

const THS_URL = process.env.THS_URL ?? "http://127.0.0.1:32805";

/** Fund a fresh regtest address and wait for the output before constructing a spend. */
export async function faucet(rpc: ZcashRpc, address: string, zat: bigint): Promise<void> {
  // Same idempotency key on every attempt: ths fails transiently while another process (e.g. the maker) mines.
  const body = JSON.stringify({ address, amount_zatoshi: Number(zat), idempotency_key: bytesToHex(randomBytes(8)) });
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`${THS_URL}/api/v1/faucet/address`, { method: "POST", headers: { "content-type": "application/json" }, body });
    if (res.ok) break;
    const text = await res.text();
    if (attempt >= 5 || !/checkpoint changed|synchronization failed|getblock failed/.test(text)) throw new Error(`faucet failed: ${res.status} ${text}`);
    await new Promise((r) => setTimeout(r, 1_000 * attempt));
  }

  // Native ths can acknowledge the faucet request before it broadcasts the transaction.
  for (let i = 0; i < 20; i++) {
    if ((await rpc.getAddressUtxos([address])).length) return;
    await rpc.generate(1);
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("faucet funds never confirmed");
}
