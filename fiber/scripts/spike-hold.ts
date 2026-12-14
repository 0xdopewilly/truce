// Spike: prove the Truce hold-invoice lifecycle on Fiber testnet.
//   organizer: 2 hash-only HOLD invoices (preimages stay in this script)
//   fan1 pays both (route fan1 -> hub -> organizer)  => organizer sees Received, money locked not moved
//   settle #1 with its preimage => fan1 payment Success + learns preimage (= ticket receipt)
//   cancel #2                   => fan1 payment Failed, balance back (funds never moved)
// Usage: npx tsx scripts/spike-hold.ts [fanName] [amountCkb]
import { ckb, paymentHash, randomPreimage, sleep, fromHex, shannonToCkb, type Hex } from "../lib/rpc.ts";
import { rpc, printBalances, type NodeName } from "../lib/topology.ts";

const FAN = (process.argv[2] ?? "fan1") as NodeName;
const AMOUNT = ckb(Number(process.argv[3] ?? 10));
const FINAL_EXPIRY_DELTA = 4 * 3600_000; // 4 h hold window at the organizer (min 160 min)
const TLC_EXPIRY_LIMIT = FINAL_EXPIRY_DELTA + 8 * 3600_000; // covers the hub hop's 4 h delta with room
const org = rpc("organizer"), fan = rpc(FAN);
const t = () => new Date().toISOString().slice(11, 23);
const orgPubkey = (await org.nodeInfo()).pubkey;

// 0) Which hash does fnn use for the default hash_algorithm? Ask it with a throwaway preimage invoice.
{
  const p = randomPreimage();
  const inv = await org.newInvoice({ amount: 1n, payment_preimage: p, description: "hash check", expiry: 60 });
  const fnnHash = inv.invoice.data.payment_hash as Hex;
  console.log(`[hash check] fnn default ${fnnHash === paymentHash(p, "ckb_hash") ? "== ckb_hash (blake2b-256, 'ckb-default-hash')" : fnnHash === paymentHash(p, "sha256") ? "== sha256" : "!= ckb_hash/sha256 ?!"}`);
  await org.cancelInvoice(fnnHash).catch(() => {});
}

// Live invoice status events from the organizer (rpc module `pubsub`).
const events: string[] = [];
const sub = await org.subscribeStoreChanges((ev) => {
  if (ev.PutCkbInvoiceStatus) events.push(`${t()} ${ev.PutCkbInvoiceStatus.payment_hash.slice(0, 10)} -> ${ev.PutCkbInvoiceStatus.invoice_status}`);
}).catch((e) => { console.log("pubsub unavailable:", e.message); return null; });

await printBalances("before", ["organizer", "hub", FAN]);

// 1) Organizer issues two hold invoices from hashes only.
const entries = [0, 1].map(() => { const preimage = randomPreimage(); return { preimage, hash: paymentHash(preimage) }; });
const invoices: string[] = [];
for (const [i, e] of entries.entries()) {
  const r = await org.newHoldInvoice({
    amount: AMOUNT, payment_hash: e.hash, description: `truce spike entry #${i + 1}`,
    expiry: 3600, final_expiry_delta: FINAL_EXPIRY_DELTA, hash_algorithm: "ckb_hash",
  });
  invoices.push(r.invoice_address);
  console.log(`${t()} hold invoice #${i + 1} ${e.hash.slice(0, 18)}… status ${(await org.getInvoice(e.hash)).status}`);
}

// 2) Fan pays both. Routing may need gossip to settle after a fresh channel open: retry on route errors.
async function pay(invoice: string) {
  for (let attempt = 0; ; attempt++) {
    try { return await fan.sendPayment({ invoice, tlc_expiry_limit: TLC_EXPIRY_LIMIT }); }
    catch (e: any) {
      if (attempt < 30 && /route|router|path/i.test(e.message)) { console.log(`${t()} route not ready (${e.message.slice(0, 90)}), retry in 10 s`); await sleep(10_000); continue; }
      throw e;
    }
  }
}
const tPay = Date.now();
const pays = [];
for (const inv of invoices) pays.push(await pay(inv));
console.log(`${t()} send_payment returned: ${pays.map((p) => p.status).join(", ")} (fees ${pays.map((p) => shannonToCkb(fromHex(p.fee))).join(", ")} CKB)`);

// A second send_payment for the same invoice must be refused (no double entry / double lock).
await fan.sendPayment({ invoice: invoices[0], tlc_expiry_limit: TLC_EXPIRY_LIMIT }).then(
  (p) => console.log(`!! duplicate send_payment accepted: ${p.status}`),
  (e) => console.log(`duplicate send_payment refused: ${e.message.slice(0, 140)}`));
// A duplicate hold invoice for the same hash must be refused too.
await org.newHoldInvoice({ amount: AMOUNT, payment_hash: entries[0].hash, expiry: 3600, final_expiry_delta: FINAL_EXPIRY_DELTA }).then(
  () => console.log("!! duplicate new_invoice accepted"), (e) => console.log(`duplicate new_invoice refused: ${e.message.slice(0, 140)}`));

// 3) Organizer sees Received for both (TLCs held, nothing moved yet).
for (const [i, e] of entries.entries()) {
  const r = await org.waitInvoice(e.hash, ["Received", "Cancelled", "Expired", "Paid"], { timeoutMs: 120_000, intervalMs: 250 });
  console.log(`${t()} invoice #${i + 1} -> ${r.status} after ${((Date.now() - tPay) / 1000).toFixed(2)} s; fan payment ${(await fan.getPayment(e.hash)).status}`);
  if (r.status !== "Received") throw new Error(`invoice #${i + 1} not Received: ${r.status}`);
}
await printBalances("both entries HELD (Received)", ["organizer", "hub", FAN]);

// Optional: RESTART_ORGANIZER=1 proves held TLCs survive an organizer restart mid-ballot.
if (process.env.RESTART_ORGANIZER) {
  const { execFileSync } = await import("node:child_process");
  const { join } = await import("node:path");
  const { ROOT } = await import("../lib/topology.ts");
  sub?.close();
  const tR = Date.now();
  console.log(`${t()} restarting organizer node while both TLCs are held…`);
  execFileSync(join(ROOT, "scripts/nodes.sh"), ["restart", "organizer"], { stdio: "inherit" });
  for (;;) { // RPC back + hub channels ready + hub connected
    try {
      const chans = await org.listChannels();
      const peers = (await org.listPeers()).peers;
      const hubPk = (await rpc("hub").nodeInfo()).pubkey;
      if (chans.length && chans.every((c) => c.state.state_name === "ChannelReady") && peers.some((p) => p.pubkey === hubPk)) break;
    } catch {}
    await sleep(1000);
  }
  console.log(`${t()} organizer back in ${((Date.now() - tR) / 1000).toFixed(1)} s; statuses after restart: ${(await Promise.all(entries.map((e) => org.getInvoice(e.hash)))).map((r) => r.status).join(", ")}; fan payments ${(await Promise.all(entries.map((e) => fan.getPayment(e.hash)))).map((p) => p.status).join(", ")}`);
}

// 4) Settle #1 (winner). Ticket = preimage the payer learns.
const tSettle = Date.now();
await org.settleInvoice(entries[0].hash, entries[0].preimage);
const won = await fan.waitPayment(entries[0].hash, { timeoutMs: 120_000, intervalMs: 250 });
console.log(`${t()} settle #1 -> fan payment ${won.status} in ${((Date.now() - tSettle) / 1000).toFixed(2)} s; preimage learned ${won.payment_preimage === entries[0].preimage ? "MATCHES (ticket receipt)" : won.payment_preimage}`);
console.log(`${t()} organizer invoice #1 status ${(await org.waitInvoice(entries[0].hash, ["Paid"], { timeoutMs: 30_000, intervalMs: 250 })).status}`);

// 5) Cancel #2 (loser). Held TLC fails back; funds never moved.
const tCancel = Date.now();
await org.cancelInvoice(entries[1].hash);
const lost = await fan.waitPayment(entries[1].hash, { timeoutMs: 120_000, intervalMs: 250 });
console.log(`${t()} cancel #2 -> fan payment ${lost.status} in ${((Date.now() - tCancel) / 1000).toFixed(2)} s (${lost.failed_error ?? ""}); invoice ${(await org.getInvoice(entries[1].hash)).status}`);

// 6) settle on a Cancelled invoice must be refused (no late "win" after release).
await org.settleInvoice(entries[1].hash, entries[1].preimage).then(() => console.log("!! settle after cancel was accepted"), (e) => console.log(`settle after cancel refused: ${e.message.slice(0, 120)}`));

await sleep(1500);
await printBalances("after (1 settled, 1 cancelled)", ["organizer", "hub", FAN]);
if (events.length) console.log("\npubsub invoice events:\n  " + events.join("\n  "));
sub?.close();
process.exit(0);
