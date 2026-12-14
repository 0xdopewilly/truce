// The published draw rule, run in the browser. Same bytes as the server (truce/server/src/hash.ts).
import blake from "blakejs";

const PERSONAL = new TextEncoder().encode("ckb-default-hash");
const init = blake.blake2bInit as unknown as (outlen: number, key?: Uint8Array, salt?: Uint8Array, personal?: Uint8Array) => ReturnType<typeof blake.blake2bInit>;
const toBytes = (h: string) => { const x = h.replace(/^0x/, ""); const out = new Uint8Array(x.length / 2); for (let i = 0; i < out.length; i++) out[i] = parseInt(x.slice(i * 2, i * 2 + 2), 16); return out; };
const toHex = (b: Uint8Array) => "0x" + Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

/** CKB's default hash: blake2b-256, personalization "ckb-default-hash". Fiber's `ckb_hash` payment hashes use it. */
export function ckbHash(...parts: string[]) {
  const ctx = init(32, undefined, undefined, PERSONAL);
  for (const p of parts) blake.blake2bUpdate(ctx, toBytes(p));
  return toHex(blake.blake2bFinal(ctx));
}
/** Fingerprint of the entry list published at close: ckb_hash over the sorted payment hashes. */
export const listHash = (sorted: string[]) => ckbHash(...sorted);
/** score = ckb_hash(block hash ‖ payment hash); lowest scores win. */
export const drawOrder = (seed: string, hashes: string[]) =>
  hashes.map((h) => ({ hash: h, score: ckbHash(seed, h) })).sort((a, b) => (a.score < b.score ? -1 : a.score > b.score ? 1 : 0));

/** Read a block hash straight from a public CKB testnet node, not from Truce. */
export async function publicBlockHash(n: number) {
  for (const url of ["https://testnet.ckb.dev/", "https://testnet.ckbapp.dev/"]) {
    try {
      const r = await fetch(url, { method: "POST", signal: AbortSignal.timeout(6000), headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "get_block_hash", params: ["0x" + n.toString(16)] }) });
      const j = await r.json();
      if (j.result) return { hash: j.result as string, source: new URL(url).host };
    } catch {}
  }
  return null;
}
