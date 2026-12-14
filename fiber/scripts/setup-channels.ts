// Idempotent: connect peers and open fan->hub and hub->organizer channels, wait for ChannelReady,
// record channel ids + funding tx hashes in channels.json.
//   npx tsx scripts/setup-channels.ts            (fan channels 3,000 CKB, hub->organizer 10,000 CKB)
//   EXTRA_HUB_CHANNEL=5000 npx tsx scripts/setup-channels.ts   (try a 2nd hub->organizer channel)
import { writeFileSync } from "node:fs";
import { ckb, localMultiaddr, sleep, type Channel } from "../lib/rpc.ts";
import { rpc, meta, FANS, channelsFile, printBalances, type NodeName } from "../lib/topology.ts";

const FAN_CHANNEL_CKB = Number(process.env.FAN_CHANNEL_CKB ?? 3000);
const HUB_CHANNEL_CKB = Number(process.env.HUB_CHANNEL_CKB ?? 10000);
const EXTRA = process.env.EXTRA_HUB_CHANNEL ? Number(process.env.EXTRA_HUB_CHANNEL) : 0;

const pubkeys: Record<string, string> = {};
for (const n of ["organizer", "hub", ...FANS] as NodeName[]) pubkeys[n] = (await rpc(n).nodeInfo()).pubkey;

async function connect(from: NodeName, to: NodeName) {
  const peers = (await rpc(from).listPeers()).peers;
  if (peers.some((p) => p.pubkey === pubkeys[to])) return;
  await rpc(from).connectPeer({ address: localMultiaddr(meta(to).p2p, pubkeys[to]), save: true });
  for (let i = 0; i < 20; i++) {
    if ((await rpc(from).listPeers()).peers.some((p) => p.pubkey === pubkeys[to])) { console.log(`connected ${from} -> ${to}`); return; }
    await sleep(500);
  }
  throw new Error(`could not connect ${from} -> ${to}`);
}

const channelsBetween = async (a: NodeName, b: NodeName, includePending = true) =>
  (await rpc(a).listChannels({ pubkey: pubkeys[b] })).filter((c) => c.state.state_name !== "Closed" && (includePending || c.state.state_name === "ChannelReady"));

async function ensureChannel(from: NodeName, to: NodeName, amountCkb: number, wantCount = 1) {
  await connect(from, to);
  const existing = (await channelsBetween(from, to)).filter((c) => !c.is_acceptor);
  if (existing.length >= wantCount) { console.log(`${from} -> ${to}: ${existing.length} channel(s) already exist`); return; }
  const t0 = Date.now();
  const r = await rpc(from).openChannel({ pubkey: pubkeys[to], funding_amount: ckb(amountCkb), public: true });
  console.log(`open_channel ${from} -> ${to} ${amountCkb} CKB: temp id ${r.temporary_channel_id}`);
  return { from, to, t0, temp: r.temporary_channel_id };
}

// Wait until the given opener-side channels are all ChannelReady.
async function waitReady(pairs: [NodeName, NodeName][], expected: number) {
  const deadline = Date.now() + 15 * 60_000;
  for (;;) {
    const states: string[] = [];
    let allReady = true, failed = 0;
    for (const [a, b] of pairs) {
      for (const c of await rpc(a).listChannels({ pubkey: pubkeys[b], include_closed: false })) {
        states.push(`${a}->${b}:${c.state.state_name}`);
        if (c.state.state_name !== "ChannelReady") allReady = false;
      }
      for (const c of await rpc(a).listChannels({ pubkey: pubkeys[b], only_pending: true }))
        if (c.state.state_name === "Closed" && c.created_at && Number(BigInt(c.created_at)) > startedAt) { failed++; states.push(`${a}->${b}:FAILED(${(c.failure_detail ?? "").slice(-90)})`); }
    }
    console.log(new Date().toISOString().slice(11, 19), states.join("  "));
    if (failed) throw new Error("a channel open failed (see above)");
    if (allReady && states.length >= expected) return;
    if (Date.now() > deadline) throw new Error("channels not ready after 15 min");
    await sleep(10_000);
  }
}
const startedAt = Date.now();

// Phase 1: fan -> hub (concurrent). The hub auto-accepts and adds 100 CKB from its own cells, so the hub
// needs >= 1 free cell per concurrent accept (scripts/split-cells.ts). Never run a big hub-funded open at the
// same time: fnn's funding builder grabs every cell it needs and can starve the accepts ("capacity not enough").
const fanPairs = FANS.map((f) => [f, "hub"] as [NodeName, NodeName]);
const opening = [];
for (const f of FANS) opening.push(await ensureChannel(f, "hub", FAN_CHANNEL_CKB));
await waitReady(fanPairs, FANS.length);

// Phase 2: hub -> organizer (main liquidity), plus an optional 2nd parallel channel.
opening.push(await ensureChannel("hub", "organizer", HUB_CHANNEL_CKB));
await waitReady([["hub", "organizer"]], 1);
if (EXTRA) { opening.push(await ensureChannel("hub", "organizer", EXTRA, 2)); await waitReady([["hub", "organizer"]], 2); }
for (const o of opening) if (o) console.log(`${o.from} -> ${o.to} ready in ~${((Date.now() - o.t0) / 1000).toFixed(0)} s (upper bound)`);
const pairs: [NodeName, NodeName][] = [...fanPairs, ["hub", "organizer"]];

// Record channel table (outpoint = molecule OutPoint: 32-byte tx hash + 4-byte LE index).
const table: any[] = [];
for (const [a, b] of pairs) {
  for (const c of (await channelsBetween(a, b, false)) as Channel[]) {
    const op = c.channel_outpoint ?? "";
    const txHash = op ? op.slice(0, 66) : null;
    table.push({
      from: a, to: b, channel_id: c.channel_id, channel_outpoint: op, funding_tx_hash: txHash,
      explorer: txHash ? `https://pudge.explorer.nervos.org/transaction/${txHash}` : null,
      local_ckb: Number(BigInt(c.local_balance)) / 1e8, remote_ckb: Number(BigInt(c.remote_balance)) / 1e8,
    });
  }
}
writeFileSync(channelsFile, JSON.stringify({ updated: new Date().toISOString(), pubkeys, channels: table }, null, 2) + "\n");
console.table(table.map((t) => ({ pair: `${t.from}->${t.to}`, id: t.channel_id.slice(0, 18), tx: t.funding_tx_hash?.slice(0, 18), local: t.local_ckb, remote: t.remote_ckb })));
await printBalances("after setup");
