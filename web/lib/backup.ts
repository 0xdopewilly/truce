// Backup mode. The Truce API runs next to our five Fiber testnet nodes on one machine. When that machine is
// off, the site would go dark, so instead it runs the same ballot rules here, in the visitor's browser.
//
// Simulated in backup mode: entries, holds, settles and cancels. No Fiber payment sits behind them.
// Still real: every draw is seeded by a CKB testnet block named when entries close, read from a public
// CKB node, and scored with the same ckb_hash rule as the live engine. /verify re-runs these draws
// against a public node exactly like live ones.
//
// Rolling ballots are a pure function of the clock (one every 3 minutes), so every tab agrees on them.
// Only facts learned from the chain (draw block, seed) and this browser's own entries are stored.
import { ckbHash, drawOrder, listHash } from "./draw";
import snapshot from "./snapshot.json";

export class BackupError extends Error { constructor(public status: number, message: string) { super(message); } }

const ROLL = 180_000;
const EPOCH = Date.UTC(2026, 11, 15);
const FIRST_ID = 1000;
const DRAW_LAG = 3;
const HISTORY = 10;
const STORE = "truce-backup-v1";
const RPCS = ["https://testnet.ckb.dev/", "https://testnet.ckbapp.dev/"];
const EXPLORER = "https://pudge.explorer.nervos.org";
const SHOWS = [
  ["Ńlá & The Tide", "Harbour Arena, Lagos"],
  ["Kòfi Brass Night", "Old Mint Hall, Accra"],
  ["Static Bloom", "Lakeside Bowl, Nairobi"],
  ["The Lowland Choir", "Granary Stage, Kigali"],
  ["Amaka Òrun Live", "Harbour Arena, Lagos"],
  ["Night Ferry", "Dockside Hall, Dar es Salaam"],
];

// ---------------------------------------------------------------- small helpers
const now = () => Date.now();
const hex = (b: Uint8Array) => "0x" + Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const utf8 = (s: string) => hex(new TextEncoder().encode(s));
const random32 = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const randomId = (n: number) => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(n)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
/** Deterministic floats in [0, 1) from a label, so every tab derives the same crowd. */
function rng(label: string) {
  let h = ckbHash(utf8(label)), i = 0;
  return () => {
    if (i === 8) { h = ckbHash(h); i = 0; }
    return parseInt(h.slice(2 + i * 8, 10 + i++ * 8), 16) / 2 ** 32;
  };
}
const nextSaturday = () => {
  const d = new Date(); d.setUTCDate(d.getUTCDate() + ((6 - d.getUTCDay() + 7) % 7 || 7));
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
};
const seatFor = (rank: number) => `SEC ${String.fromCharCode(65 + Math.floor(rank / 40))} · ROW ${String(1 + Math.floor((rank % 40) / 10)).padStart(2, "0")} · SEAT ${String(1 + (rank % 10)).padStart(2, "0")}`;

// ---------------------------------------------------------------- storage (this browser only)
type Dyn = { drawBlock?: number; seed?: string; drawnAt?: number; closedAt?: number };
type Custom = { id: string; title: string; venue: string; seats: number; price: number; crowd: number; createdAt: number; closeAt: number; key: string };
type Mine = { id: string; ballot: string; createdAt: number; lockMs: number; preimage: string; hash: string; token: string; payer: string; leftAt?: number; admittedAt?: number };
type Store = { dyn: Record<string, Dyn>; custom: Record<string, Custom>; entries: Record<string, Mine> };

function load(): Store {
  try { const s = JSON.parse(localStorage.getItem(STORE) ?? "{}"); return { dyn: s.dyn ?? {}, custom: s.custom ?? {}, entries: s.entries ?? {} }; }
  catch { return { dyn: {}, custom: {}, entries: {} }; }
}
/** Read the latest copy, change it, write it back: other tabs may have written in between. */
function save(change: (s: Store) => void) {
  const s = load(); change(s);
  try { localStorage.setItem(STORE, JSON.stringify(s)); } catch {}
}

// ---------------------------------------------------------------- the chain (real, public CKB testnet)
type Header = { number: number; hash: string; timestamp: number };
async function rpc<T>(method: string, params: unknown[]): Promise<T | null> {
  for (const url of RPCS) {
    try {
      const r = await fetch(url, { method: "POST", signal: AbortSignal.timeout(6000), headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
      const j = await r.json();
      if (j.result) return j.result as T;
    } catch {}
  }
  return null;
}
const parseHeader = (h: { number: string; hash: string; timestamp: string } | null): Header | null =>
  h ? { number: Number(BigInt(h.number)), hash: h.hash, timestamp: Number(BigInt(h.timestamp)) } : null;
let tipCache: { at: number; v: Header | null } = { at: 0, v: null };
let tipFlight: Promise<Header | null> | null = null;
const headers = new Map<number, Header>();
let avgMs: number | null = null;
const chain = {
  tip(): Promise<Header | null> {
    if (tipCache.v && now() - tipCache.at < 2000) return Promise.resolve(tipCache.v);
    tipFlight ??= rpc<{ number: string; hash: string; timestamp: string }>("get_tip_header", []).then((h) => {
      const v = parseHeader(h); if (v) tipCache = { at: now(), v }; tipFlight = null; return v ?? tipCache.v;
    });
    return tipFlight;
  },
  async header(n: number) {
    if (headers.has(n)) return headers.get(n)!;
    const h = parseHeader(await rpc("get_header_by_number", ["0x" + n.toString(16)]));
    if (h) headers.set(n, h);
    return h;
  },
  /** Average block time over the last 300 blocks, to place a ballot that closed while no tab was watching. */
  async avg() {
    if (avgMs) return avgMs;
    const tip = await chain.tip(); if (!tip) return 8000;
    const old = await chain.header(tip.number - 300);
    avgMs = old ? Math.max(1000, (tip.timestamp - old.timestamp) / 300) : 8000;
    return avgMs;
  },
};

// ---------------------------------------------------------------- ballots
type Def = { id: string; kind: "rolling" | "custom"; title: string; venue: string; seats: number; price: number; crowd: number; createdAt: number; closeAt: number; key?: string };
const currentK = () => Math.floor((now() - EPOCH) / ROLL);
function rolling(k: number): Def {
  const r = rng(`rolling:${k}`);
  const [title, venue] = SHOWS[k % SHOWS.length];
  return { id: String(FIRST_ID + k), kind: "rolling", title, venue, seats: 12, price: 25, crowd: 38 + Math.floor(r() * 16), createdAt: EPOCH + k * ROLL, closeAt: EPOCH + (k + 1) * ROLL };
}
function def(id: string): Def | null {
  const c = load().custom[id];
  if (c) return { ...c, kind: "custom" };
  const k = Number(id) - FIRST_ID;
  return /^\d+$/.test(id) && k >= 0 && k <= currentK() ? rolling(k) : null;
}
const dynOf = (id: string): Dyn => load().dyn[id] ?? {};
const closeOf = (d: Def, dy: Dyn) => dy.closedAt ?? d.closeAt;

// the crowd: fixed per ballot, spread over the window like the live engine's demo fans
type Row = { key: string; kind: "you" | "crowd"; createdAt: number; lockMs: number; preimage: string; hash: string; payer: string; leftAt?: number; mine?: Mine };
const crowdCache = new Map<string, Row[]>();
function crowdOf(d: Def): Row[] {
  const hit = crowdCache.get(`${d.id}:${d.createdAt}`); if (hit) return hit;
  const r = rng(`crowd:${d.id}:${d.createdAt}`);
  const window = d.closeAt - d.createdAt;
  // custom ballots fill fast so an organiser can watch the count climb; rolling ones trickle in
  const span = d.kind === "custom" ? Math.min(window * 0.5, 9000) : window * 0.85;
  const rows = Array.from({ length: d.crowd }, (_, i): Row => {
    const at = d.kind === "custom" ? (span * i) / Math.max(1, d.crowd) + r() * 300 : r() * span;
    const preimage = ckbHash(utf8(`truce-backup:${d.id}:${d.createdAt}:${i}`));
    return { key: `c${i}`, kind: "crowd", createdAt: d.createdAt + 400 + Math.round(at), lockMs: Math.round(90 + r() * 260), preimage, hash: ckbHash(preimage), payer: `fan${1 + (i % 3)}` };
  });
  crowdCache.set(`${d.id}:${d.createdAt}`, rows);
  return rows;
}

/** Every entry of a ballot that exists at time t, in arrival order. */
function rowsOf(d: Def, dy: Dyn, t: number, s = load()): Row[] {
  const close = closeOf(d, dy);
  const crowd = crowdOf(d).filter((c) => c.createdAt <= Math.min(t, close));
  const you = Object.values(s.entries).filter((e) => e.ballot === d.id && e.createdAt <= t)
    .map((e): Row => ({ key: e.id, kind: "you", createdAt: e.createdAt, lockMs: e.lockMs, preimage: e.preimage, hash: e.hash, payer: e.payer, leftAt: e.leftAt, mine: e }));
  return [...crowd, ...you].sort((a, b) => a.createdAt - b.createdAt);
}

type Draw = { order: { hash: string; score: string }[]; rank: Map<string, number>; list: string; held: number; settleMs: number; releaseMs: number; delay: Map<string, number> };
const drawCache = new Map<string, Draw>();
/** The draw: entries held at the close, ranked by ckb_hash(block hash ‖ payment hash), lowest `seats` win. */
function drawOf(d: Def, dy: Dyn, rows: Row[]): Draw | null {
  const close = closeOf(d, dy);
  // entries already on the wire at the close still land, as on the live engine
  const held = rows.filter((r) => r.createdAt <= close && r.createdAt + r.lockMs <= close + 3000 && !(r.leftAt && r.leftAt <= close));
  const sorted = held.map((r) => r.hash).sort();
  const list = listHash(sorted);
  if (!dy.seed) return { order: [], rank: new Map(), list, held: held.length, settleMs: 0, releaseMs: 0, delay: new Map() };
  const memo = `${d.id}:${dy.seed}:${list}`;
  const hit = drawCache.get(memo); if (hit) return hit;
  const order = drawOrder(dy.seed, sorted);
  const rank = new Map(order.map((o, i) => [o.hash, i]));
  // settle and cancel go out together; each payer hears back a few hundred milliseconds later
  const r = rng(`timing:${d.id}:${dy.seed}`);
  const settleBase = 520 + r() * 380, releaseBase = 600 + r() * 450;
  const delay = new Map<string, number>();
  let settleMs = 0, releaseMs = 0;
  for (const o of order) {
    const won = rank.get(o.hash)! < d.seats;
    const ms = Math.round((won ? settleBase : releaseBase) * (0.35 + 0.65 * (parseInt(o.score.slice(-6), 16) / 0xffffff)));
    delay.set(o.hash, ms);
    if (won) settleMs = Math.max(settleMs, ms); else releaseMs = Math.max(releaseMs, ms);
  }
  const out = { order, rank, list, held: held.length, settleMs, releaseMs, delay };
  drawCache.set(memo, out);
  return out;
}

type Status = "issued" | "held" | "won" | "released" | "failed";
function statusOf(r: Row, d: Def, dy: Dyn, dr: Draw | null, t: number): Status {
  if (r.leftAt && r.leftAt <= t) return "released";
  if (t < r.createdAt + r.lockMs) return "issued";
  const rank = dr?.rank.get(r.hash);
  if (!dy.seed || dy.drawnAt == null || rank == null) return "held";
  const won = rank < d.seats;
  return t >= dy.drawnAt + (dr!.delay.get(r.hash) ?? 0) ? (won ? "won" : "released") : "held";
}

function ballotStatus(d: Def, dy: Dyn, dr: Draw | null, t: number) {
  if (t < closeOf(d, dy)) return "open" as const;
  if (dy.drawBlock == null) return "closing" as const;
  if (!dy.seed || dy.drawnAt == null) return "drawing" as const;
  return t < dy.drawnAt + Math.max(dr?.settleMs ?? 0, dr?.releaseMs ?? 0) ? ("settling" as const) : ("drawn" as const);
}

/** Learn what the chain has to say about a closed ballot: name its draw block, then read that block's hash. */
async function advance(d: Def) {
  const close = closeOf(d, dynOf(d.id));
  if (now() < close) return;
  if (dynOf(d.id).drawBlock == null) {
    const tip = await chain.tip(); if (!tip) return;
    let n = tip.number;
    // nobody was watching when it closed: place the close on the chain by average block time
    if (now() - close > 20_000) n = tip.number - Math.max(0, Math.round((tip.timestamp - close) / (await chain.avg())));
    save((s) => { s.dyn[d.id] = { ...s.dyn[d.id], drawBlock: s.dyn[d.id]?.drawBlock ?? n + DRAW_LAG }; });
  }
  const dy = dynOf(d.id);
  if (dy.drawBlock != null && !dy.seed) {
    const tip = await chain.tip(); if (!tip || tip.number < dy.drawBlock) return;
    const h = await chain.header(dy.drawBlock); if (!h) return;
    const drawnAt = Math.min(now(), Math.max(h.timestamp, close) + 1500);
    save((s) => { const x = s.dyn[d.id] ?? {}; if (!x.seed) s.dyn[d.id] = { ...x, seed: h.hash, drawnAt }; });
  }
}

// ---------------------------------------------------------------- views (same shapes as the live API)
function ballotView(d: Def, withEntries: boolean) {
  const t = now(), s = load(), dy = s.dyn[d.id] ?? {};
  const rows = rowsOf(d, dy, t, s);
  const closed = t >= closeOf(d, dy);
  const dr = closed ? drawOf(d, dy, rows) : null;
  const status = ballotStatus(d, dy, dr, t);
  const c = { issued: 0, held: 0, won: 0, released: 0, failed: 0 };
  const st = rows.map((r) => statusOf(r, d, dy, dr, t));
  st.forEach((x) => c[x]++);
  const done = status === "drawn";
  const v: Record<string, unknown> = {
    id: d.id, kind: d.kind, title: d.title, venue: d.venue, date: nextSaturday(), seats: d.seats, price: d.price,
    status, createdAt: d.createdAt, closeAt: d.closeAt, closedAt: closed ? closeOf(d, dy) : null,
    locked: c.held + c.won + c.released, counts: c,
    listHash: dy.drawBlock != null ? dr!.list : null, entryCount: dy.drawBlock != null ? dr!.held : null,
    drawBlock: dy.drawBlock ?? null, seed: dy.seed ?? null, drawnAt: dy.drawnAt ?? null,
    settleMs: done ? dr!.settleMs : null, releaseMs: done ? dr!.releaseMs : null,
    winners: dy.seed ? Math.min(d.seats, dr!.held) : null, released: done ? c.released : null, failures: done ? 0 : null,
    blockUrl: dy.drawBlock != null ? `${EXPLORER}/block/${dy.drawBlock}` : null,
    tip: status === "closing" || status === "drawing" ? tipCache.v?.number ?? null : null,
  };
  if (withEntries) {
    v.entries = rows.map((r, i) => {
      const rank = dy.seed ? dr?.rank.get(r.hash) ?? null : null;
      return { n: i + 1, kind: r.kind, status: st[i], hash: r.hash, lockMs: st[i] === "issued" ? null : r.lockMs, rank, score: rank != null ? dr!.order[rank].score : null };
    });
  }
  return v;
}

function entryView(e: Mine) {
  const d = def(e.ballot)!;
  const t = now(), s = load(), dy = s.dyn[d.id] ?? {};
  const rows = rowsOf(d, dy, Math.max(t, e.createdAt), s);
  const i = rows.findIndex((r) => r.key === e.id);
  const row = rows[i];
  const dr = t >= closeOf(d, dy) ? drawOf(d, dy, rows) : null;
  const status = statusOf(row, d, dy, dr, t);
  const rank = dy.seed && status !== "issued" ? dr?.rank.get(e.hash) ?? null : null;
  return {
    id: e.id, ballot: e.ballot, n: i + 1, status, payer: e.payer, hash: e.hash, invoice: null,
    lockMs: status === "issued" ? null : e.lockMs, heldAt: status === "issued" ? null : e.createdAt + e.lockMs,
    rank, seat: rank != null && rank < d.seats ? seatFor(rank) : null, score: rank != null ? dr!.order[rank].score : null, error: null,
    ticket: status === "won" ? e.preimage : null, admittedAt: e.admittedAt ?? null,
    title: d.title, venue: d.venue, date: nextSaturday(), price: d.price,
  };
}

// ---------------------------------------------------------------- the API, answered in the browser
const clampInt = (v: unknown, lo: number, hi: number, dflt: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt; };
const text = (v: unknown, max: number, dflt: string) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : dflt);
let payerRr = 0;

export const backupStats = { ...snapshot.stats, refundsOwed: 0 };
export const backupStatsAt = snapshot.at;

export async function handle(method: string, path: string, opts: { key?: string; json?: unknown } = {}): Promise<unknown> {
  const [p, qs = ""] = path.split("?");
  const m = (re: RegExp) => p.match(re);
  let r: RegExpMatchArray | null;

  if (method === "GET" && p === "/health") return { ok: true, backup: true };
  if (method === "GET" && p === "/stats") return backupStats;

  if (method === "GET" && p === "/ballots") {
    const k = currentK();
    const recent = Array.from({ length: Math.min(HISTORY, k + 1) }, (_, i) => rolling(k - i));
    const custom = Object.values(load().custom).map((c): Def => ({ ...c, kind: "custom" }));
    const all = [...recent, ...custom];
    await Promise.all(all.map((d) => advance(d)));
    const views = all.map((d) => ballotView(d, false))
      .filter((b) => b.kind === "rolling" || b.status !== "drawn" || now() - (b.createdAt as number) < 3600_000)
      .sort((a, b) => (b.createdAt as number) - (a.createdAt as number));
    return { live: String(FIRST_ID + k), ballots: views };
  }

  if (method === "POST" && p === "/ballots") {
    const s = load();
    const open = Object.values(s.custom).filter((c) => now() < (s.dyn[c.id]?.closedAt ?? c.closeAt)).length;
    if (open >= 2) throw new BackupError(503, "Two test ballots are already running. Try again in a few minutes.");
    const i = (opts.json ?? {}) as Record<string, unknown>;
    let id = "";
    do id = String(90000 + Math.floor(Math.random() * 10000)); while (s.custom[id]);
    const t = now();
    const c: Custom = {
      id, key: randomId(18), createdAt: t, title: text(i.title, 60, "Test show"), venue: text(i.venue, 60, "Test venue"),
      seats: clampInt(i.seats, 1, 40, 10), price: clampInt(i.price, 1, 20, 10), crowd: clampInt(i.crowd, 0, 60, 30),
      closeAt: t + clampInt(i.closeIn, 30, 900, 300) * 1000,
    };
    save((x) => { x.custom[id] = c; });
    return { id, key: c.key };
  }

  if (method === "GET" && (r = m(/^\/ballots\/(\d{3,})$/))) {
    const d = def(r[1]); if (!d) throw new BackupError(404, "No such ballot");
    await advance(d);
    return ballotView(d, /(^|&)entries(=|&|$)/.test(qs));
  }

  if (method === "POST" && (r = m(/^\/ballots\/(\d{3,})\/enter$/))) {
    const d = def(r[1]); if (!d) throw new BackupError(404, "No such ballot");
    const close = closeOf(d, dynOf(d.id));
    if (now() >= close) throw new BackupError(409, "Entries for this ballot are closed");
    if (close - now() < 3000) throw new BackupError(409, "Entries close in a moment. The next ballot opens right after.");
    const preimage = random32();
    const e: Mine = {
      id: randomId(6), ballot: d.id, createdAt: now(), lockMs: Math.round(110 + Math.random() * 240),
      preimage, hash: ckbHash(preimage), token: randomId(18), payer: `fan${1 + (payerRr++ % 3)}`,
    };
    save((x) => { x.entries[e.id] = e; });
    return { ...entryView(e), token: e.token };
  }

  if (method === "POST" && (r = m(/^\/ballots\/(\d{3,})\/close$/))) {
    const d = def(r[1]); if (!d) throw new BackupError(404, "No such ballot");
    if (d.kind !== "custom" || !d.key || opts.key !== d.key) throw new BackupError(403, "Only this ballot's organiser can close it");
    save((x) => { const dy = x.dyn[d.id] ?? {}; if (!dy.closedAt && now() < d.closeAt) x.dyn[d.id] = { ...dy, closedAt: now() }; });
    return { ok: true };
  }

  if ((r = m(/^\/entries\/([\w-]{6,})\/hold$/)) && method === "GET") {
    // the live API reads this from the payer node's channel; here it is modelled, and says so
    const e = load().entries[r[1]];
    if (!e || opts.key !== e.token) throw new BackupError(404, "No such entry");
    const v = entryView(e), d = def(e.ballot)!, r2 = rng(`hold:${e.payer}:${d.id}`);
    const holds = 3 + Math.floor(r2() * 12), base = 2899.975 - holds * d.price * 1.001;
    const mineHeld = v.status === "held" || v.status === "issued";
    return {
      node: e.payer, peer: "hub", channel: "simulated", at: now(), simulated: true,
      spendable: +(base - (mineHeld ? d.price * 1.001 : 0)).toFixed(3), locked: +((holds + (mineHeld ? 1 : 0)) * d.price * 1.001).toFixed(3), holds: holds + (mineHeld ? 1 : 0),
      tlc: v.status === "issued" || v.status === "held" ? { id: parseInt(e.hash.slice(2, 6), 16), amount: +(d.price * 1.001).toFixed(3), status: "Committed", expiry: e.createdAt + 4 * 3600_000 } : null,
    };
  }

  if ((r = m(/^\/entries\/([\w-]{6,})(\/leave)?$/))) {
    const e = load().entries[r[1]];
    if (!e || opts.key !== e.token) throw new BackupError(404, "No such entry");
    const d = def(e.ballot); if (!d) throw new BackupError(404, "No such entry");
    if (method === "GET" && !r[2]) { await advance(d); return entryView(e); }
    if (method === "POST" && r[2]) {
      const v = entryView(e);
      if (v.status !== "held" || now() >= closeOf(d, dynOf(d.id))) throw new BackupError(409, "This hold can't be cancelled now");
      save((x) => { if (x.entries[e.id]) x.entries[e.id].leftAt = now(); });
      return { ok: true };
    }
  }

  if (method === "POST" && p === "/gate") {
    const i = (opts.json ?? {}) as Record<string, unknown>;
    const preimage = String(i.ticket ?? "").trim().replace(/^truce:/, "").toLowerCase();
    if (!/^0x[0-9a-f]{64}$/.test(preimage)) return { ok: false, reason: "That isn't a Truce ticket." };
    const hash = ckbHash(preimage);
    const e = Object.values(load().entries).find((x) => x.hash === hash);
    const v = e ? entryView(e) : null;
    if (!e || !v || v.status !== "won") return { ok: false, reason: "No winning entry has this secret. In backup mode the gate only knows tickets won in this browser." };
    if (e.admittedAt) return { ok: false, reason: "Already used at the gate", at: e.admittedAt, ballot: v.ballot, title: v.title, seat: v.seat, hash: e.hash };
    const commit = i.admit !== false;
    if (commit) save((x) => { if (x.entries[e.id]) x.entries[e.id].admittedAt = now(); });
    return { ok: true, admitted: commit, ballot: v.ballot, title: v.title, seat: v.seat, n: v.n, hash: e.hash };
  }

  throw new BackupError(404, "Not found");
}
