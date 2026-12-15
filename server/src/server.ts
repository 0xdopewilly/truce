// Truce API: plain node:http, JSON + server-sent events. Public data only, except an entry's own view (token).
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { Engine, HttpError } from "./engine.ts";
import { q, type BallotRow, type EntryRow } from "./db.ts";
import { EXPLORER, tipNumber } from "./ckb.ts";

const PORT = Number(process.env.PORT ?? 8740);
const engine = new Engine();

// ---------------------------------------------------------------- views
function counts(id: string) {
  const c = { issued: 0, held: 0, won: 0, released: 0, failed: 0 } as Record<string, number>;
  for (const r of q.counts.all(id) as { status: string; c: number }[]) c[r.status] = r.c;
  return c;
}
function ballotView(b: BallotRow, withEntries = false) {
  const c = counts(b.id);
  const v: Record<string, unknown> = {
    id: b.id, kind: b.kind, title: b.title, venue: b.venue, date: b.date_label, seats: b.seats, price: b.price_ckb,
    status: b.status, createdAt: b.created_at, closeAt: b.close_at, closedAt: b.closed_at,
    locked: c.held + c.won + c.released, counts: c,
    listHash: b.list_hash, entryCount: b.entry_count, drawBlock: b.draw_block, seed: b.seed, drawnAt: b.drawn_at,
    settleMs: b.settle_ms, releaseMs: b.release_ms, winners: b.winners, released: b.released, failures: b.failures,
    blockUrl: b.draw_block ? `${EXPLORER}/block/${b.draw_block}` : null,
    tip: b.status === "drawing" || b.status === "closing" ? engine.tip || null : null,
  };
  if (withEntries) {
    v.entries = (q.entriesOf.all(b.id) as EntryRow[]).map((e) => ({
      n: e.n, kind: e.kind, status: e.status, hash: e.payment_hash, lockMs: e.lock_ms, rank: e.rank, score: e.score,
    }));
  }
  return v;
}
function entryView(e: EntryRow) {
  const b = engine.ballot(e.ballot_id)!;
  return {
    id: e.id, ballot: e.ballot_id, n: e.n, status: e.status, payer: e.payer, hash: e.payment_hash, invoice: e.invoice,
    lockMs: e.lock_ms, heldAt: e.held_at, rank: e.rank, seat: e.seat, score: e.score, error: e.error,
    // the ticket is the preimage the payer's own node received when the hold settled
    ticket: e.status === "won" ? e.ticket : null, admittedAt: e.admitted_at,
    title: b.title, venue: b.venue, date: b.date_label, price: b.price_ckb,
  };
}
function stats() {
  const t = q.totals.get() as { locked: number; won: number; released: number; draws: number; failed: number };
  const locks = (q.lockStats.all() as { lock_ms: number }[]).map((r) => r.lock_ms).sort((a, b) => a - b);
  const p50 = locks.length ? locks[Math.floor(locks.length / 2)] : null;
  const last = (q.ballots.all(30) as BallotRow[]).filter((b) => b.status === "drawn");
  const med = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] : null);
  return {
    locked: t.locked, won: t.won, released: t.released, draws: t.draws, failed: t.failed, refundsOwed: 0,
    lockP50Ms: p50, settleMedianMs: med(last.map((b) => b.settle_ms!).filter(Boolean)), releaseMedianMs: med(last.map((b) => b.release_ms!).filter(Boolean)),
  };
}

// health must answer instantly (the site picks live or backup mode from it), so the tip is refreshed in the background
let tipSeen: { at: number; n: number | null } = { at: 0, n: null };
function healthTip() {
  if (Date.now() - tipSeen.at > 10_000) { tipSeen.at = Date.now(); void tipNumber().then((n) => { tipSeen.n = n; }).catch(() => {}); }
  return tipSeen.n;
}

// ---------------------------------------------------------------- tiny router
const hits = new Map<string, number[]>();
function limit(req: IncomingMessage, key: string, max: number, windowMs: number) {
  // hosted path is browser -> Vercel -> tunnel -> here, so the visitor is the first x-forwarded-for hop
  const ip = (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() || (req.headers["cf-connecting-ip"] as string) || req.socket.remoteAddress || "?";
  if (process.env.TRUCE_DEBUG_IP) console.log(`ip ${key}: xff=${req.headers["x-forwarded-for"]} cf=${req.headers["cf-connecting-ip"]} -> ${ip}`);
  const k = `${key}:${ip}`, t = Date.now();
  const list = (hits.get(k) ?? []).filter((x) => t - x < windowMs);
  if (list.length >= max) throw new HttpError(429, "Slow down a little and try again.");
  list.push(t); hits.set(k, list);
}
async function body(req: IncomingMessage) {
  let s = "";
  for await (const chunk of req) { s += chunk; if (s.length > 10_000) throw new HttpError(413, "Too big"); }
  try { return s ? JSON.parse(s) : {}; } catch { throw new HttpError(400, "Bad JSON"); }
}
const send = (res: ServerResponse, status: number, v: unknown) => {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(v));
};
const clampInt = (v: unknown, lo: number, hi: number, d: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const text = (v: unknown, max: number, d: string) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : d);

function sse(req: IncomingMessage, res: ServerResponse, channel: string) {
  res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive", "x-accel-buffering": "no" });
  res.write("retry: 2000\n\n");
  const on = (m: unknown) => res.write(`data: ${JSON.stringify(m)}\n\n`);
  engine.bus.on(channel, on);
  const ping = setInterval(() => res.write(": ping\n\n"), 15_000);
  req.on("close", () => { clearInterval(ping); engine.bus.off(channel, on); });
}

const server = createServer(async (req, res) => {
  res.setHeader("access-control-allow-origin", "*");
  res.setHeader("access-control-allow-headers", "content-type, authorization");
  res.setHeader("access-control-allow-methods", "GET, POST, OPTIONS");
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
  const url = new URL(req.url ?? "/", "http://x");
  const p = url.pathname.replace(/\/+$/, "");
  const m = (re: RegExp) => p.match(re);
  try {
    if (!engine.ready && p !== "/api/health") throw new HttpError(503, "Starting up");
    let r: RegExpMatchArray | null;
    if (req.method === "GET" && p === "/api/health") return send(res, 200, { ok: engine.ready, tip: healthTip(), lastError: engine.lastError || null });
    if (req.method === "GET" && p === "/api/stats") return send(res, 200, stats());
    if (req.method === "GET" && p === "/api/network") return send(res, 200, await engine.network());
    if (req.method === "GET" && p === "/api/ballots") {
      const list = (q.ballots.all(40) as BallotRow[]).filter((b) => b.kind === "rolling" || b.status !== "drawn" || Date.now() - b.created_at < 3600_000);
      return send(res, 200, { live: engine.ensureRolling(), ballots: list.map((b) => ballotView(b)) });
    }
    if (req.method === "POST" && p === "/api/ballots") {
      limit(req, "create", 4, 3600_000);
      const open = (q.openBallots.all() as BallotRow[]).filter((b) => b.kind === "custom").length;
      if (open >= 2) throw new HttpError(503, "Two test ballots are already running. Try again in a few minutes.");
      const i = await body(req);
      const out = engine.createBallot({
        kind: "custom", title: text(i.title, 60, "Test show"), venue: text(i.venue, 60, "Test venue"),
        seats: clampInt(i.seats, 1, 40, 10), price: clampInt(i.price, 1, 20, 10), crowd: clampInt(i.crowd, 0, 60, 30),
        closeInMs: clampInt(i.closeIn, 30, 900, 300) * 1000,
      });
      return send(res, 201, out);
    }
    if (req.method === "GET" && (r = m(/^\/api\/ballots\/(\d{3,})$/))) {
      const b = engine.ballot(r[1]); if (!b) throw new HttpError(404, "No such ballot");
      return send(res, 200, ballotView(b, url.searchParams.has("entries")));
    }
    if (req.method === "GET" && (r = m(/^\/api\/ballots\/(\d{3,})\/events$/))) return sse(req, res, `b:${r[1]}`);
    if (req.method === "GET" && p === "/api/events") return sse(req, res, "all");
    if (req.method === "POST" && (r = m(/^\/api\/ballots\/(\d{3,})\/enter$/))) {
      limit(req, "enter", 8, 60_000);
      const e = await engine.enter(r[1], "you");
      return send(res, 201, { ...entryView(e), token: e.token });
    }
    if (req.method === "POST" && (r = m(/^\/api\/ballots\/(\d{3,})\/close$/))) {
      const b = engine.ballot(r[1]); if (!b) throw new HttpError(404, "No such ballot");
      const key = (req.headers.authorization ?? "").replace(/^Bearer /, "");
      if (b.kind !== "custom" || !b.organiser_key || key !== b.organiser_key) throw new HttpError(403, "Only this ballot's organiser can close it");
      void engine.close(b.id).catch((e) => console.error("close", e));
      return send(res, 202, { ok: true });
    }
    if (req.method === "GET" && (r = m(/^\/api\/entries\/([\w-]{6,})$/))) {
      const e = engine.entry(r[1]);
      const key = (req.headers.authorization ?? "").replace(/^Bearer /, "");
      if (!e || key !== e.token) throw new HttpError(404, "No such entry");
      return send(res, 200, entryView(e));
    }
    if (req.method === "GET" && (r = m(/^\/api\/entries\/([\w-]{6,})\/hold$/))) {
      const e = engine.entry(r[1]);
      const key = (req.headers.authorization ?? "").replace(/^Bearer /, "");
      if (!e || key !== e.token) throw new HttpError(404, "No such entry");
      return send(res, 200, await engine.hold(e));
    }
    if (req.method === "POST" && (r = m(/^\/api\/entries\/([\w-]{6,})\/leave$/))) {
      const e = engine.entry(r[1]);
      const key = (req.headers.authorization ?? "").replace(/^Bearer /, "");
      if (!e || key !== e.token) throw new HttpError(404, "No such entry");
      await engine.leave(e);
      return send(res, 200, { ok: true });
    }
    if (req.method === "POST" && p === "/api/gate") {
      limit(req, "gate", 30, 60_000);
      const i = await body(req);
      return send(res, 200, engine.admit(String(i.ticket ?? "").trim(), i.admit !== false));
    }
    throw new HttpError(404, "Not found");
  } catch (e: any) {
    const status = e instanceof HttpError ? e.status : 500;
    if (status === 500) console.error(e);
    send(res, status, { error: status === 500 ? "Something went wrong on the server" : e.message });
  }
});

server.listen(PORT, "127.0.0.1", () => console.log(`truce api on http://127.0.0.1:${PORT}`));
engine.init().then(() => console.log("engine ready")).catch((e) => { console.error("engine init failed", e); process.exit(1); });
