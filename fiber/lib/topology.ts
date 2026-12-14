// Loads nodes.json (public info only) and gives a FiberRpc per node.
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { FiberRpc, channelSummary, type Channel } from "./rpc.ts";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export type NodeName = "organizer" | "hub" | "fan1" | "fan2" | "fan3";
export interface NodeMeta { name: NodeName; rpc: number; p2p: number; address: string; lockArgs: string }
export const NODES: NodeMeta[] = JSON.parse(readFileSync(join(ROOT, "nodes.json"), "utf8"));
export const FANS: NodeName[] = ["fan1", "fan2", "fan3"];

export function rpc(name: NodeName, maxInFlight = 16) {
  const n = NODES.find((x) => x.name === name)!;
  return new FiberRpc(`http://127.0.0.1:${n.rpc}`, { maxInFlight, name });
}
export const meta = (name: NodeName) => NODES.find((x) => x.name === name)!;
export const channelsFile = join(ROOT, "channels.json");
export const loadChannels = () => (existsSync(channelsFile) ? JSON.parse(readFileSync(channelsFile, "utf8")) : null);

export async function printBalances(label: string, names: NodeName[] = ["organizer", "hub", "fan1", "fan2", "fan3"]) {
  console.log(`\n--- channel balances: ${label} ---`);
  const pk: Record<string, string> = {};
  for (const n of NODES) pk[(await rpc(n.name).nodeInfo()).pubkey] = n.name;
  for (const n of names) {
    const chans: Channel[] = await rpc(n).listChannels();
    for (const c of chans) {
      const s = channelSummary(c);
      console.log(`${n.padEnd(9)} <-> ${(pk[c.pubkey] ?? s.peer).padEnd(9)} ${s.state.padEnd(14)} local ${s.local.toFixed(4).padStart(11)}  remote ${s.remote.toFixed(4).padStart(11)}  offered ${s.offered.toFixed(2).padStart(8)}  received ${s.received.toFixed(2).padStart(8)}  tlcs ${s.tlcs}`);
    }
  }
}
