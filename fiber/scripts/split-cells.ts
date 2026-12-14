// Split a node's on-chain CKB into several cells so fnn can fund several channels at once.
// fnn locks a cell into each pending funding tx; with one big cell, a 2nd concurrent open/accept
// fails with "capacity not enough" until the first funding tx commits.
//   npx tsx scripts/split-cells.ts hub 8 500     -> output 0 = all the rest (big), outputs 1..8 = 500 CKB each
// Order matters: fnn (ckb-sdk) picks cells in indexer order, so the big cell must come FIRST, else a large
// opener funding sweeps up every small cell before reaching the big one and starves concurrent accepts.
import { ccc } from "@ckb-ccc/core";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "../lib/topology.ts";

const [name, countS, sizeS] = process.argv.slice(2);
const count = Number(countS ?? 8), size = Number(sizeS ?? 500);
const client = new ccc.ClientPublicTestnet({ url: "http://127.0.0.1:8114" });
const hex = readFileSync(join(ROOT, ".secrets", `${name}.key`), "utf8").trim();
const signer = new ccc.SignerCkbPrivateKey(client, "0x" + hex);
const { script: lock } = await signer.getRecommendedAddressObj();
const tx = ccc.Transaction.from({
  outputs: [{ lock, capacity: ccc.fixedPointFrom(62) }, ...Array.from({ length: count }, () => ({ lock, capacity: ccc.fixedPointFrom(size) }))],
});
await tx.completeInputsAll(signer); // consolidate every live cell of this key
await tx.completeFeeChangeToOutput(signer, 0, 1000); // everything left goes to output 0
const hash = await signer.sendTransaction(tx);
console.log(`${name}: split tx ${hash}\n  https://pudge.explorer.nervos.org/transaction/${hash}`);
const t0 = Date.now();
for (;;) {
  const r = await client.getTransaction(hash);
  if (r?.status === "committed") { console.log(`committed in ${((Date.now() - t0) / 1000).toFixed(0)} s`); break; }
  await new Promise((r) => setTimeout(r, 3000));
}
process.exit(0);
