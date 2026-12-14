// Spike: a Truce ballot at small-concert scale on Fiber testnet.
//   N entries spread across fan1..fan3, each its own HOLD invoice (hash-only) at the organizer.
//   1) issue N hold invoices   2) fans pay concurrently, wait until ALL are Received (locked)
//   3) draw: deterministic shuffle seeded by sha256(runId || sorted payment hashes) -> K winners
//   4) settle winners (fans get preimage = ticket)   5) cancel losers (held TLCs fail back, nothing moved)
// Usage: npx tsx scripts/spike-ballot.ts [N=90] [winners=N/3] [amountCkb=10]
//   env CONC=per-node RPC concurrency (default 12), FINAL_EXPIRY_H (default 4)
import { createHash } from "node:crypto";
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { ckb, paymentHash, randomPreimage, sleep, fromHex, shannonToCkb, FiberRpc, type Hex, type InvoiceStatus } from "../lib/rpc.ts";
import { rpc, FANS, ROOT, printBalances, type NodeName } from "../lib/topology.ts";

const N = Number(process.argv[2] ?? 90);
const K = Number(process.argv[3] ?? Math.floor(N / 3));
const AMOUNT = ckb(Number(process.argv[4] ?? 10));
const CONC = Number(process.env.CONC ?? 12);
const FINAL_EXPIRY_DELTA = Number(process.env.FINAL_EXPIRY_H ?? 4) * 3600_000;
const TLC_EXPIRY_LIMIT = FINAL_EXPIRY_DELTA + 8 * 3600_000;
const runId = `ballot-${new Date().toISOString().replace(/[:.]/g, "-")}`;

const org = rpc("organizer", CONC);
const fans: Record<string, FiberRpc> = Object.fromEntries(FANS.map((f) => [f, rpc(f, CONC)]));
const now = () => performance.now();
const secs = (ms: number) => (ms / 1000).toFixed(2) + " s";
const pct = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))] : NaN; };
const stat = (xs: number[]) => xs.length ? `p50 ${secs(pct(xs, 50))}  p95 ${secs(pct(xs, 95))}  max ${secs(Math.max(...xs))}` : "n/a";

interface Entry { i: number; fan: NodeName; preimage: Hex; hash: Hex; invoice?: string; tSend?: number; tReceived?: number; tDone?: number; sendError?: string; payStatus?: string; payError?: string | null; winner?: boolean }
const entries: Entry[] = Array.from({ length: N }, (_, i) => { const preimage = randomPreimage(); return { i, fan: FANS[i % FANS.length], preimage, hash: paymentHash(preimage) }; });
const byHash = new Map(entries.map((e) => [e.hash, e]));

// Organizer invoice status stream (pubsub) + polling fallback.
const statusSeen = new Map<Hex, { status: InvoiceStatus; t: number }>();
const sub = await org.subscribeStoreChanges((ev) => {
  const c = ev.PutCkbInvoiceStatus; if (!c || !byHash.has(c.payment_hash)) return;
  statusSeen.set(c.payment_hash, { status: c.invoice_status, t: now() });
  const e = byHash.get(c.payment_hash)!; if (c.invoice_status === "Received" && !e.tReceived) e.tReceived = now();
}).catch((e) => { console.log("pubsub unavailable, polling only:", e.message); return null; });

async function waitInvoices(list: Entry[], want: InvoiceStatus, timeoutMs: number) {
  const end = now() + timeoutMs; let lastPoll = 0;
  for (;;) {
    // An entry is resolved when the invoice reaches `want` OR the payer's payment already Failed
    // (e.g. "no path found" once every organizer channel is at 125 in-flight TLCs).
    const pending = list.filter((e) => statusSeen.get(e.hash)?.status !== want && e.payStatus !== "Failed");
    if (!pending.length) return list.filter((e) => statusSeen.get(e.hash)?.status !== want);
    if (now() > end) return pending;
    if (now() - lastPoll > 3000) { // fallback poll in case an event was missed
      lastPoll = now();
      await Promise.all(pending.map(async (e) => {
        const r = await org.getInvoice(e.hash);
        if (r.status === want && statusSeen.get(e.hash)?.status !== want) { statusSeen.set(e.hash, { status: r.status, t: now() }); if (want === "Received" && !e.tReceived) e.tReceived = now(); }
        else if (want === "Received") { const p = await fans[e.fan].getPayment(e.hash).catch(() => null); if (p?.status === "Failed") { e.payStatus = "Failed"; e.payError = p.failed_error; } }
      }));
    }
    await sleep(100);
  }
}
async function waitPayments(list: Entry[], want: "Success" | "Failed", timeoutMs: number) {
  const end = now() + timeoutMs;
  let pending = list;
  while (pending.length && now() < end) {
    await Promise.all(pending.map(async (e) => {
      const p = await fans[e.fan].getPayment(e.hash);
      if (p.status === "Success" || p.status === "Failed") { e.payStatus = p.status; e.payError = p.failed_error; e.tDone = now(); if (p.status === "Success" && p.payment_preimage !== e.preimage) e.payError = "preimage mismatch"; }
    }));
    pending = pending.filter((e) => e.payStatus !== "Success" && e.payStatus !== "Failed");
    if (pending.length) await sleep(250);
  }
  return list.filter((e) => e.payStatus !== want);
}
const allStats = () => [org, ...Object.values(fans)].reduce((a, r) => ({ calls: a.calls + r.stats.calls, http429: a.http429 + r.stats.http429, retries: a.retries + r.stats.retries, errors: a.errors + r.stats.errors }), { calls: 0, http429: 0, retries: 0, errors: 0 });

console.log(`${runId}: ${N} entries x ${shannonToCkb(AMOUNT)} CKB across ${FANS.join("/")}, ${K} winners, per-node RPC concurrency ${CONC}, hold window ${FINAL_EXPIRY_DELTA / 3600_000} h`);
await printBalances("before");

// 1) issue hold invoices
let t0 = now();
await Promise.all(entries.map(async (e) => {
  const r = await org.newHoldInvoice({ amount: AMOUNT, payment_hash: e.hash, description: `truce ${runId} #${e.i}`, expiry: 3600, final_expiry_delta: FINAL_EXPIRY_DELTA, hash_algorithm: "ckb_hash" });
  e.invoice = r.invoice_address;
}));
const tIssue = now() - t0;
console.log(`\n[1] issued ${N} hold invoices in ${secs(tIssue)}`);

// 2) fans pay concurrently; wait for all Received (held)
// PIN=1: the app load-balances instead of the router. Each entry is pinned to one hub->organizer channel
// (round robin) via build_router + send_payment_with_router, so N up to 125 x channels locks reliably.
const PIN = !!process.env.PIN;
const pk = { hub: (await rpc("hub").nodeInfo()).pubkey, organizer: (await org.nodeInfo()).pubkey };
const orgChannels = (await rpc("hub").listChannels({ pubkey: pk.organizer })).filter((c) => c.state.state_name === "ChannelReady").map((c) => c.channel_outpoint!);
const fanChannel: Record<string, Hex> = {};
for (const f of FANS) fanChannel[f] = (await fans[f].listChannels({ pubkey: pk.hub })).find((c) => c.state.state_name === "ChannelReady")!.channel_outpoint!;
if (PIN) console.log(`    PIN mode: ${orgChannels.length} hub->organizer channels, round robin`);
t0 = now();
await Promise.all(entries.map(async (e) => {
  e.tSend = now();
  try {
    if (PIN) {
      const { router_hops } = await fans[e.fan].buildRouter({
        amount: AMOUNT, final_tlc_expiry_delta: FINAL_EXPIRY_DELTA,
        hops_info: [{ pubkey: pk.hub, channel_outpoint: fanChannel[e.fan] }, { pubkey: pk.organizer, channel_outpoint: orgChannels[e.i % orgChannels.length] }],
      });
      await fans[e.fan].sendPaymentWithRouter({ router: router_hops, invoice: e.invoice! });
    } else {
      await fans[e.fan].sendPayment({ invoice: e.invoice!, tlc_expiry_limit: TLC_EXPIRY_LIMIT });
    }
  } catch (err: any) { e.sendError = err.message; }
}));
const tSendAll = now() - t0;
const sendFailed = entries.filter((e) => e.sendError);
console.log(`[2] ${N - sendFailed.length}/${N} send_payment accepted in ${secs(tSendAll)}${sendFailed.length ? `; send errors: ${[...new Set(sendFailed.map((e) => e.sendError!.slice(0, 140)))].join(" | ")}` : ""}`);
const notLocked = await waitInvoices(entries.filter((e) => !e.sendError), "Received", 300_000);
const tLockAll = now() - t0;
const payFailed = entries.filter((e) => e.payStatus === "Failed");
if (payFailed.length) console.log(`    ${payFailed.length} entries failed to lock (payer saw Failed): ${[...new Set(payFailed.map((e) => (e.payError ?? "").slice(0, 120)))].join(" | ")}`);
await Promise.all(payFailed.map((e) => org.cancelInvoice(e.hash).catch(() => {}))); // close their Open invoices
const locked = entries.filter((e) => statusSeen.get(e.hash)?.status === "Received");
console.log(`    ${locked.length}/${N} Received (locked) — all locked ${secs(tLockAll)} after first send; per-entry send->Received ${stat(locked.map((e) => e.tReceived! - e.tSend!))}`);
if (notLocked.length) {
  for (const e of notLocked.slice(0, 5)) { const p = await fans[e.fan].getPayment(e.hash).catch((x) => ({ status: "?", failed_error: x.message })); console.log(`    not locked #${e.i} ${e.fan}: invoice ${(await org.getInvoice(e.hash)).status}, payment ${p.status} ${p.failed_error ?? ""}`); }
}
// Snapshot in-flight TLCs per channel while held.
const heldSnapshot: string[] = [];
for (const n of ["hub", ...FANS] as NodeName[]) for (const c of await rpc(n).listChannels()) if (c.pending_tlcs.length) heldSnapshot.push(`${n}<->${c.pubkey.slice(0, 8)} ${c.pending_tlcs.length} TLCs (offered ${shannonToCkb(fromHex(c.offered_tlc_balance))} / received ${shannonToCkb(fromHex(c.received_tlc_balance))} CKB)`);
console.log("    held TLCs per channel:\n      " + heldSnapshot.join("\n      "));

// 3) draw (deterministic, verifiable from public data: runId + sorted payment hashes)
const seed = createHash("sha256").update(runId + entries.map((e) => e.hash).sort().join("")).digest();
const order = locked.map((e) => e);
let h = seed;
for (let i = order.length - 1; i > 0; i--) { h = createHash("sha256").update(h).digest(); const j = Number(h.readBigUInt64BE(0) % BigInt(i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
const winners = order.slice(0, Math.min(K, order.length)); winners.forEach((e) => (e.winner = true));
const losers = locked.filter((e) => !e.winner);
console.log(`[3] draw seed ${seed.toString("hex").slice(0, 16)}…: ${winners.length} winners, ${losers.length} losers`);

// 4) settle winners
t0 = now();
const settleErr: string[] = [];
await Promise.all(winners.map((e) => org.settleInvoice(e.hash, e.preimage).catch((x) => settleErr.push(`#${e.i}: ${x.message}`))));
const tSettleCalls = now() - t0;
const winFail = await waitPayments(winners, "Success", 180_000);
const tSettleAll = now() - t0;
console.log(`[4] settle_invoice x${winners.length} returned in ${secs(tSettleCalls)}; all winner payments Success in ${secs(tSettleAll)} (per-entry ${stat(winners.filter((e) => e.tDone).map((e) => e.tDone! - t0))}); failures ${winFail.length}${settleErr.length ? `; settle errors: ${settleErr.slice(0, 3).join(" | ")}` : ""}`);
for (const e of winFail.slice(0, 5)) console.log(`    winner #${e.i} ${e.fan}: ${e.payStatus} ${e.payError ?? ""}`);

// 5) cancel losers
t0 = now();
const cancelErr: string[] = [];
await Promise.all(losers.map((e) => org.cancelInvoice(e.hash).catch((x) => cancelErr.push(`#${e.i}: ${x.message}`))));
const tCancelCalls = now() - t0;
const loseFail = await waitPayments(losers, "Failed", 180_000);
const tReleaseAll = now() - t0;
console.log(`[5] cancel_invoice x${losers.length} returned in ${secs(tCancelCalls)}; all loser payments Failed (released) in ${secs(tReleaseAll)} (per-entry ${stat(losers.filter((e) => e.tDone).map((e) => e.tDone! - t0))}); anomalies ${loseFail.length}${cancelErr.length ? `; cancel errors: ${cancelErr.slice(0, 3).join(" | ")}` : ""}`);
const reasons = [...new Set(losers.map((e) => e.payError))]; console.log(`    loser failure reasons: ${reasons.join(", ")}`);

await sleep(3000);
await printBalances("after");
const st = allStats();
console.log(`\nRPC: ${st.calls} calls, HTTP 429: ${st.http429}, retries ${st.retries}, rpc errors ${st.errors}`);
const result = {
  runId, pinned: PIN, N, K, amountCkb: shannonToCkb(AMOUNT), conc: CONC, finalExpiryDeltaMs: FINAL_EXPIRY_DELTA,
  issueMs: Math.round(tIssue), sendAllMs: Math.round(tSendAll), lockAllMs: Math.round(tLockAll), locked: locked.length, sendErrors: sendFailed.length, lockFailures: payFailed.length,
  lockLatencyMs: { p50: Math.round(pct(locked.map((e) => e.tReceived! - e.tSend!), 50)), p95: Math.round(pct(locked.map((e) => e.tReceived! - e.tSend!), 95)) },
  settleCallsMs: Math.round(tSettleCalls), settleAllMs: Math.round(tSettleAll), winners: winners.length, winnerFailures: winFail.length,
  cancelCallsMs: Math.round(tCancelCalls), releaseAllMs: Math.round(tReleaseAll), losers: losers.length, loserAnomalies: loseFail.length,
  rpc: st, heldSnapshot, drawSeed: seed.toString("hex"),
  winnersList: winners.map((e) => ({ i: e.i, fan: e.fan, payment_hash: e.hash })),
};
mkdirSync(join(ROOT, "runs"), { recursive: true });
writeFileSync(join(ROOT, "runs", `${runId}.json`), JSON.stringify(result, null, 2) + "\n");
console.log(`saved runs/${runId}.json`);
sub?.close();
process.exit(0);
