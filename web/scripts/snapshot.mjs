// Bakes the live node's running totals into the build. Backup mode shows them, dated, when the node is offline.
// Runs before `next build`; if the node can't be reached it keeps the last snapshot in lib/snapshot.json.
import { writeFileSync } from "node:fs";

const API = (process.env.TRUCE_API ?? "").replace(/\/$/, "");
const out = new URL("../lib/snapshot.json", import.meta.url);
if (!API) { console.log("snapshot: no TRUCE_API, keeping the last one"); process.exit(0); }
try {
  const r = await fetch(`${API}/api/stats`, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const stats = await r.json();
  if (typeof stats.locked !== "number") throw new Error("unexpected body");
  writeFileSync(out, JSON.stringify({ at: Date.now(), stats }, null, 2) + "\n");
  console.log(`snapshot: ${stats.draws} draws, ${stats.locked} holds`);
} catch (e) {
  console.log(`snapshot: live node unreachable (${e.message}), keeping the last one`);
}
