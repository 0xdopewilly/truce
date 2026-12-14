// CKB's default hash: blake2b-256 with personalization "ckb-default-hash".
// Fiber's `ckb_hash` payment hashes use it, and so does the draw.
import blake from "blakejs";

const PERSONAL = new TextEncoder().encode("ckb-default-hash");
export type Hex = `0x${string}`;

export const hexToBytes = (h: string) => Uint8Array.from(Buffer.from(h.replace(/^0x/, ""), "hex"));
export const bytesToHex = (b: Uint8Array): Hex => `0x${Buffer.from(b).toString("hex")}`;

// blakejs takes (outlen, key, salt, personal); its .d.ts only lists the first two
const init = blake.blake2bInit as unknown as (outlen: number, key?: Uint8Array, salt?: Uint8Array, personal?: Uint8Array) => ReturnType<typeof blake.blake2bInit>;

export function ckbHash(...parts: (string | Uint8Array)[]): Hex {
  const ctx = init(32, undefined, undefined, PERSONAL);
  for (const p of parts) blake.blake2bUpdate(ctx, typeof p === "string" ? hexToBytes(p) : p);
  return bytesToHex(blake.blake2bFinal(ctx));
}

/** The published draw rule. score = ckb_hash(seed ‖ payment_hash); the lowest `seats` scores win. */
export function drawOrder(seed: Hex, paymentHashes: Hex[]) {
  return paymentHashes
    .map((h) => ({ hash: h, score: ckbHash(seed, h) }))
    .sort((a, b) => (a.score < b.score ? -1 : a.score > b.score ? 1 : 0));
}

/** Commitment to the entry list, published when entries close: ckb_hash of the sorted payment hashes. */
export const listHash = (sorted: Hex[]) => ckbHash(...sorted);
