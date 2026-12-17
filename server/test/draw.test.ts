// The draw rule, checked three ways: against CKB's own hash, against real draws recorded on CKB testnet, and
// against the copy of the rule that runs in the browser on /verify.
//   pnpm test            (offline)
//   CKB_RPC=1 pnpm test  (also reads each draw block's hash from a public CKB testnet node)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ckbHash, drawOrder, listHash, type Hex } from "../src/hash.ts";

// the copy of the rule that runs in the browser; needs web/'s packages (pnpm install in web/)
// (the path is a variable so `tsc` here doesn't need web/'s packages)
type DrawRule = { listHash(sorted: string[]): string; drawOrder(seed: string, hashes: string[]): { hash: string; score: string }[] };
const WEB_RULE = "../../web/lib/draw.ts";
const web = (await import(WEB_RULE).catch(() => null)) as DrawRule | null;
const noWeb = !web && "install web/ dependencies to compare the browser's copy of the rule";

/** A block hash read straight from a public CKB testnet node. */
async function publicBlockHash(n: number) {
  for (const url of ["https://testnet.ckb.dev/", "https://testnet.ckbapp.dev/"]) {
    try {
      const r = await fetch(url, { method: "POST", signal: AbortSignal.timeout(10_000), headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "get_block_hash", params: ["0x" + n.toString(16)] }) });
      const j = await r.json();
      if (j.result) return j.result as string;
    } catch {}
  }
  return null;
}

type Fixture = {
  ballot: string; title: string; seats: number; drawBlock: number; seed: Hex; listHash: Hex;
  entries: { n: number; paymentHash: Hex; outcome: "paid" | "cancelled"; rank: number; seat: string | null }[];
  tickets?: { paymentHash: Hex; preimage: Hex }[];
};
const load = (id: string): Fixture => JSON.parse(readFileSync(new URL(`./fixtures/ballot-${id}.json`, import.meta.url), "utf8"));
const draws = ["676", "685"].map(load);

test("ckb_hash is CKB's blake2b-256 (personalization ckb-default-hash)", () => {
  // the hash of nothing, as CKB defines it
  assert.equal(ckbHash(new Uint8Array()), "0x44f4c69744d5f8c55d642062949dcae49bc4e7ef43d388c5a12f42b5633d163e");
});

test("a ticket is the preimage of its Fiber payment hash", () => {
  const t = draws[0].tickets![0];
  assert.equal(ckbHash(t.preimage), t.paymentHash);
  assert.ok(draws[0].entries.some((e) => e.paymentHash === t.paymentHash && e.outcome === "paid"), "the ticket's entry was paid");
});

test("drawOrder is sorted by score, lowest first, and does not depend on input order", () => {
  const { seed, entries } = draws[0];
  const hashes = entries.map((e) => e.paymentHash);
  const a = drawOrder(seed, hashes), b = drawOrder(seed, [...hashes].reverse());
  assert.deepEqual(a, b);
  for (let i = 1; i < a.length; i++) assert.ok(a[i - 1].score < a[i].score);
  for (const o of a) assert.equal(o.score, ckbHash(seed, o.hash));
});

test("a different block picks different winners", () => {
  const { seed, seats, entries } = draws[0];
  const hashes = entries.map((e) => e.paymentHash);
  const other = ("0x" + "00".repeat(32)) as Hex;
  const w1 = new Set(drawOrder(seed, hashes).slice(0, seats).map((o) => o.hash));
  const w2 = new Set(drawOrder(other, hashes).slice(0, seats).map((o) => o.hash));
  assert.notDeepEqual(w1, w2);
});

for (const d of draws) {
  test(`ballot ${d.ballot} (${d.title}): the published list fingerprint matches the entries`, () => {
    const sorted = d.entries.map((e) => e.paymentHash).sort();
    assert.equal(listHash(sorted), d.listHash);
  });

  test(`ballot ${d.ballot}: re-running the draw picks exactly the ${d.seats} entries that were paid, in rank order`, () => {
    const order = drawOrder(d.seed, d.entries.map((e) => e.paymentHash));
    const paid = d.entries.filter((e) => e.outcome === "paid").sort((a, b) => a.rank - b.rank);
    assert.equal(paid.length, d.seats);
    assert.deepEqual(order.slice(0, d.seats).map((o) => o.hash), paid.map((e) => e.paymentHash));
    // and every other hold was cancelled, nothing left over
    assert.equal(d.entries.filter((e) => e.outcome === "cancelled").length, d.entries.length - d.seats);
    order.forEach((o, rank) => assert.equal(d.entries.find((e) => e.paymentHash === o.hash)!.rank, rank));
  });

  test(`ballot ${d.ballot}: the browser's copy of the rule (/verify) agrees with the server's`, { skip: noWeb }, () => {
    const hashes = d.entries.map((e) => e.paymentHash);
    assert.equal(web!.listHash([...hashes].sort()), d.listHash);
    assert.deepEqual(web!.drawOrder(d.seed, hashes), drawOrder(d.seed, hashes));
  });

  test(`ballot ${d.ballot}: the seed is the hash of CKB testnet block #${d.drawBlock}`, { skip: !process.env.CKB_RPC && "set CKB_RPC=1 to read the block from a public node" }, async () => {
    const block = await publicBlockHash(d.drawBlock);
    assert.ok(block, "a public CKB testnet node answered");
    assert.equal(block, d.seed);
  });
}
