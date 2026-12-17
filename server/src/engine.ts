// Truce ballot engine: hold invoices on the organiser's Fiber node, a draw seeded by a CKB block
// named before it exists, winners settled (preimage released = ticket), everyone else cancelled.
import { EventEmitter } from "node:events";
import { randomBytes } from "node:crypto";
import { FiberRpc, ckb, paymentHash, randomPreimage, sleep, fromHex, shannonToCkb, type Hex, type Channel } from "./fiber.ts";
import { drawOrder, listHash } from "./hash.ts";
import { tipNumber, blockHash } from "./ckb.ts";
import { db, q, update, meta, type BallotRow, type EntryRow } from "./db.ts";

const HOST = process.env.FIBER_HOST ?? "127.0.0.1";
const PORTS = { organizer: 8327, hub: 8337, fan1: 8347, fan2: 8357, fan3: 8367 } as const;
export const FANS = ["fan1", "fan2", "fan3"] as const;
type Fan = (typeof FANS)[number];

/**
 * Hold window. A ballot settles or cancels long before it ends. It must be at least the channels'
 * tlc_expiry_delta (4 h): build_router spaces pinned hops by this value and fnn then checks each gap
 * against the channel's own delta ("route hop incoming_tlc_expiry is too small" below 4 h).
 */
const FINAL_EXPIRY_MS = 4 * 3600_000;
/** The draw block is the tip at close + this many blocks (~25 s on testnet). */
const DRAW_LAG = 3;
/** 2 organiser channels x 125 in-flight TLCs, less headroom. */
const MAX_INFLIGHT = 230;
const ROLL_MS = Number(process.env.ROLL_MS ?? 4 * 60_000);

export class HttpError extends Error { constructor(public status: number, message: string) { super(message); } }

const SHOWS = [
  ["Ńlá & The Tide", "Harbour Arena, Lagos"],
  ["Kòfi Brass Night", "Old Mint Hall, Accra"],
  ["Static Bloom", "Lakeside Bowl, Nairobi"],
  ["The Lowland Choir", "Granary Stage, Kigali"],
  ["Amaka Òrun Live", "Harbour Arena, Lagos"],
  ["Night Ferry", "Dockside Hall, Dar es Salaam"],
];

const rpc = (name: keyof typeof PORTS, max = 40) => new FiberRpc(`http://${HOST}:${PORTS[name]}`, { maxInFlight: max, name });
const now = () => Date.now();
const nextSaturday = () => {
  const d = new Date(); d.setUTCDate(d.getUTCDate() + ((6 - d.getUTCDay() + 7) % 7 || 7));
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
};
const seatFor = (rank: number) => `SEC ${String.fromCharCode(65 + Math.floor(rank / 40))} · ROW ${String(1 + Math.floor((rank % 40) / 10)).padStart(2, "0")} · SEAT ${String(1 + (rank % 10)).padStart(2, "0")}`;

export class Engine {
  bus = new EventEmitter();
  org = rpc("organizer");
  hub = rpc("hub", 8);
  fans: Record<Fan, FiberRpc> = { fan1: rpc("fan1"), fan2: rpc("fan2"), fan3: rpc("fan3") };
  pk = { hub: "", organizer: "" };
  orgChannels: Hex[] = [];
  fanChannel = {} as Record<Fan, Hex>;
  /** fans whose channel to the hub is open right now; entries are only paid from these */
  readyFans: Fan[] = [];
  private rr = 0;
  private orgRr = 0;
  private payStart = new Map<Hex, number>();
  private timers = new Map<string, NodeJS.Timeout[]>();
  private drawing = new Set<string>();
  ready = false;
  tip = 0;
  lastError = "";

  constructor() { this.bus.setMaxListeners(0); }

  emit(ballotId: string, ev: Record<string, unknown>) {
    const msg = { ballot: ballotId, at: now(), ...ev };
    this.bus.emit(`b:${ballotId}`, msg);
    this.bus.emit("all", msg);
  }

  async init() {
    this.pk.hub = (await this.hub.nodeInfo()).pubkey;
    this.pk.organizer = (await this.org.nodeInfo()).pubkey;
    await this.loadRoutes();
    await this.org.subscribeStoreChanges((ev) => {
      const c = ev.PutCkbInvoiceStatus;
      if (c?.invoice_status === "Received") this.markHeld(c.payment_hash);
    }).catch((e) => console.log("pubsub unavailable, polling only:", e.message));
    setInterval(() => this.poll().catch((e) => (this.lastError = String(e.message))), 2000);
    // channels can close under us (a long outage lets holds expire, and peers force-close), so re-read them
    setInterval(() => this.loadRoutes().catch((e) => (this.lastError = `routes: ${e.message}`)), 30_000);
    this.ready = true;
    await this.resume();
  }

  private async loadRoutes() {
    const ready = (c: Channel) => c.state.state_name === "ChannelReady";
    // a channel carries at most 125 holds; leave out one that stranded holds have nearly filled
    const room = (c: Channel) => ready(c) && c.pending_tlcs.length < 110;
    const org = (await this.hub.listChannels({ pubkey: this.pk.organizer })).filter(room).map((c) => c.channel_outpoint!);
    const fans: Fan[] = [];
    for (const f of FANS) {
      const c = (await this.fans[f].listChannels({ pubkey: this.pk.hub })).find(room);
      if (c) { this.fanChannel[f] = c.channel_outpoint!; fans.push(f); }
    }
    this.orgChannels = org;
    this.readyFans = fans;
  }

  // ---------------------------------------------------------------- ballots
  private nextId() {
    const n = Number(meta.get("seq") ?? "12") + 1;
    meta.set("seq", String(n));
    return String(n).padStart(3, "0");
  }

  createBallot(o: { kind: "rolling" | "custom"; title: string; venue: string; seats: number; price: number; crowd: number; closeInMs: number }) {
    const id = this.nextId();
    const key = o.kind === "custom" ? randomBytes(18).toString("base64url") : null;
    const t = now();
    q.insertBallot.run(id, o.kind, o.title, o.venue, nextSaturday(), o.seats, o.price, o.crowd, key, t, t + o.closeInMs);
    this.schedule(this.ballot(id)!);
    this.emit(id, { type: "opened" });
    return { id, key };
  }

  ballot(id: string) { return q.ballot.get(id) as BallotRow | undefined; }

  /** Timers for one open ballot: crowd entries spread over the window, then the close. Safe to call again after a restart. */
  private schedule(b: BallotRow) {
    this.clear(b.id);
    const ts: NodeJS.Timeout[] = [];
    const left = Math.max(0, b.close_at - now());
    const have = (q.entriesOf.all(b.id) as EntryRow[]).filter((e) => e.kind === "crowd").length;
    const todo = Math.max(0, b.crowd - have);
    // custom ballots fill fast so an organiser can watch the count climb; rolling ones trickle in
    const span = b.kind === "custom" ? Math.min(left * 0.5, 9000) : left * 0.85;
    for (let i = 0; i < todo; i++) {
      const at = b.kind === "custom" ? (span * i) / Math.max(1, todo) + Math.random() * 300 : Math.random() * span;
      ts.push(setTimeout(() => this.enter(b.id, "crowd").catch(() => {}), at));
    }
    ts.push(setTimeout(() => this.close(b.id).catch((e) => console.error("close", b.id, e)), left));
    this.timers.set(b.id, ts);
  }
  private clear(id: string) { for (const t of this.timers.get(id) ?? []) clearTimeout(t); this.timers.delete(id); }

  ensureRolling() {
    // only a ballot still taking entries counts: the next one opens the moment the last one closes
    const open = (q.openBallots.all() as BallotRow[]).find((b) => b.kind === "rolling" && b.status === "open");
    if (open) return open.id;
    const seq = Number(meta.get("seq") ?? "12");
    const [title, venue] = SHOWS[seq % SHOWS.length];
    return this.createBallot({ kind: "rolling", title, venue, seats: 12, price: 25, crowd: 38 + Math.floor(Math.random() * 16), closeInMs: ROLL_MS }).id;
  }

  // ---------------------------------------------------------------- entries
  private pickFan(): Fan {
    if (!this.readyFans.length || !this.orgChannels.length) throw new HttpError(503, "The organiser's channels are being reopened. Try again in a few minutes.");
    return this.readyFans[this.rr++ % this.readyFans.length];
  }

  async enter(ballotId: string, kind: "you" | "crowd") {
    const b = this.ballot(ballotId);
    if (!b) throw new HttpError(404, "No such ballot");
    if (b.status !== "open" || now() > b.close_at) throw new HttpError(409, "Entries for this ballot are closed");
    if (kind === "you" && b.close_at - now() < 3000) throw new HttpError(409, "Entries close in a moment. The next ballot opens right after.");
    if ((q.inflight.get() as { c: number }).c >= Math.min(MAX_INFLIGHT, 115 * this.orgChannels.length)) throw new HttpError(503, "The organiser's channels are full right now. Try again in a minute.");
    const payer = this.pickFan();
    const preimage = randomPreimage();
    const hash = paymentHash(preimage);
    const id = randomBytes(6).toString("base64url");
    const token = randomBytes(18).toString("base64url");
    const n = (q.nextN.get(ballotId) as { n: number }).n;
    q.insertEntry.run(id, ballotId, n, kind, payer, hash, preimage, token, now());
    try {
      // a HOLD invoice: the node gets only the hash; the preimage stays here until the draw
      const inv = await this.org.newHoldInvoice({
        amount: ckb(b.price_ckb), payment_hash: hash, currency: "Fibt", hash_algorithm: "ckb_hash",
        description: `Truce ballot ${b.id} entry ${n}`, expiry: 3600, final_expiry_delta: FINAL_EXPIRY_MS,
      });
      update("entries", id, { invoice: inv.invoice_address });
    } catch (e: any) {
      update("entries", id, { status: "failed", error: `invoice: ${e.message}`.slice(0, 300) });
      throw new HttpError(502, "The organiser node did not issue an invoice");
    }
    this.emit(ballotId, { type: "entry", n, kind, status: "issued" });
    void this.pay(this.entry(id)!, b);
    return this.entry(id)!;
  }

  entry(id: string) { return q.entry.get(id) as EntryRow | undefined; }

  /** The demo wallet: one of our fan nodes pays the hold invoice over a pinned route fan -> hub -> organiser. */
  private async pay(e: EntryRow, b: BallotRow) {
    const fan = this.fans[e.payer as Fan];
    this.payStart.set(e.payment_hash, now());
    try {
      const { router_hops } = await fan.buildRouter({
        amount: ckb(b.price_ckb), final_tlc_expiry_delta: FINAL_EXPIRY_MS,
        hops_info: [
          { pubkey: this.pk.hub, channel_outpoint: this.fanChannel[e.payer as Fan] },
          { pubkey: this.pk.organizer, channel_outpoint: this.orgChannels[this.orgRr++ % this.orgChannels.length] },
        ],
      });
      await fan.sendPaymentWithRouter({ router: router_hops, invoice: e.invoice! });
    } catch (err: any) {
      await this.fail(e, `pay: ${err.message}`);
    }
  }

  private async fail(e: EntryRow, why: string) {
    update("entries", e.id, { status: "failed", error: why.slice(0, 300), done_at: now() });
    await this.org.cancelInvoice(e.payment_hash).catch(() => {});
    this.emit(e.ballot_id, { type: "entry", n: e.n, kind: e.kind, status: "failed" });
  }

  private markHeld(hash: Hex) {
    const e = q.entryByHash.get(hash) as EntryRow | undefined;
    if (!e || e.status !== "issued") return;
    const t = now();
    const lock = t - (this.payStart.get(hash) ?? e.created_at);
    this.payStart.delete(hash);
    update("entries", e.id, { status: "held", held_at: t, lock_ms: lock });
    this.emit(e.ballot_id, { type: "entry", n: e.n, kind: e.kind, status: "held", lockMs: lock });
  }

  /** Fallback for missed pubsub events, and for payments that failed at the payer. */
  private async poll() {
    const stale = db.prepare("SELECT * FROM entries WHERE status = 'issued' AND created_at < ?").all(now() - 2500) as EntryRow[];
    for (const e of stale) {
      const inv = await this.org.getInvoice(e.payment_hash).catch(() => null);
      if (inv?.status === "Received") { this.markHeld(e.payment_hash); continue; }
      const p = await this.fans[e.payer as Fan].getPayment(e.payment_hash).catch(() => null);
      if (p?.status === "Failed") await this.fail(e, `payer: ${p.failed_error ?? "failed"}`);
      else if (!p && now() - e.created_at > 20_000) await this.fail(e, "payment never started");
    }
    if (now() - this.reconciledAt > 20_000) { this.reconciledAt = now(); await this.reconcile(); }
  }

  // A draw waits two minutes for every payer to confirm. If the network drops in that window, the settles and cancels
  // may not have reached Fiber, or may have gone through while the entries stayed "held" here. Finish what the draw
  // started (settle the winners, cancel the rest) and read each payer's real outcome to put the record right.
  private reconciledAt = 0;
  private reconcileTries = new Map<string, { n: number; at: number }>();
  private async reconcile() {
    const late = db.prepare(`SELECT e.* FROM entries e JOIN ballots b ON b.id = e.ballot_id
      WHERE e.status = 'held' AND b.status = 'drawn' AND b.drawn_at < ? AND b.drawn_at > ? ORDER BY b.drawn_at DESC LIMIT 120`)
      .all(now() - 150_000, now() - 24 * 3600_000) as EntryRow[];
    const touched = new Set<string>();
    for (const e of late) {
      // ask often at first, then every five minutes: a hold on a force-closed channel can take hours to settle on chain
      const t = this.reconcileTries.get(e.id) ?? { n: 0, at: 0 };
      if (t.n >= 5 && now() - t.at < 300_000) continue;
      this.reconcileTries.set(e.id, { n: t.n + 1, at: now() });
      // a settle or cancel is sent at most three times: on a force-closed channel the invoice stays "Received" until
      // the hold resolves on chain, and asking again changes nothing
      if (e.rank != null && t.n < 3) {
        const inv = await this.org.getInvoice(e.payment_hash).catch(() => null);
        if (inv?.status === "Received") {
          const won = e.rank < this.ballot(e.ballot_id)!.seats;
          await (won ? this.org.settleInvoice(e.payment_hash, e.preimage) : this.org.cancelInvoice(e.payment_hash))
            .then(() => console.log(`reconcile: ${won ? "settled" : "cancelled"} ballot ${e.ballot_id} entry ${e.n}`))
            .catch((x) => console.error(`reconcile ${won ? "settle" : "cancel"} ${e.ballot_id}/${e.n}:`, x.message));
        }
      }
      const p = await this.fans[e.payer as Fan].getPayment(e.payment_hash).catch(() => null);
      if (p?.status === "Success" && p.payment_preimage === e.preimage) update("entries", e.id, { status: "won", ticket: p.payment_preimage, done_at: now(), error: null });
      else if (p?.status === "Failed") update("entries", e.id, { status: e.rank != null && e.rank < this.ballot(e.ballot_id)!.seats ? "failed" : "released", done_at: now(), error: e.rank != null && e.rank < this.ballot(e.ballot_id)!.seats ? "drawn, but the settle never reached the payer" : null });
      else continue;
      touched.add(e.ballot_id);
    }
    for (const id of touched) {
      const n = (s: string) => (q.entriesWith.all(id, s) as EntryRow[]).length;
      const ranked = (q.entriesOf.all(id) as EntryRow[]).filter((e) => e.rank != null);
      update("ballots", id, { released: n("released"), failures: ranked.filter((e) => e.status === "held" || e.status === "failed").length });
      console.log(`reconciled ballot ${id}: ${n("won")} won, ${n("released")} released, ${n("held")} still open`);
    }
  }

  // ---------------------------------------------------------------- close + draw
  async close(id: string) {
    const b = this.ballot(id);
    if (!b || b.status !== "open") return;
    this.clear(id);
    update("ballots", id, { status: "closing", closed_at: now() });
    this.emit(id, { type: "closing" });
    if (b.kind === "rolling") this.ensureRolling();
    // let entries already on the wire land (they were paid before the close)
    for (let i = 0; i < 12 && (q.entriesWith.all(id, "issued") as EntryRow[]).length; i++) await sleep(250);
    for (const e of q.entriesWith.all(id, "issued") as EntryRow[]) await this.fail(e, "arrived after entries closed");
    const held = q.entriesWith.all(id, "held") as EntryRow[];
    const sorted = held.map((e) => e.payment_hash).sort();
    const tip = await tipNumber();
    update("ballots", id, { status: "drawing", list_hash: listHash(sorted), entry_count: sorted.length, draw_block: tip + DRAW_LAG });
    this.emit(id, { type: "closed", entries: sorted.length, listHash: listHash(sorted), drawBlock: tip + DRAW_LAG, tip });
    await this.draw(id);
  }

  async draw(id: string) {
    if (this.drawing.has(id)) return;
    this.drawing.add(id);
    try {
      let b = this.ballot(id)!;
      // 1) wait for the named block
      let seed: Hex | null = null;
      for (;;) {
        const tip = await tipNumber().catch(() => 0);
        if (tip) this.tip = tip;
        this.emit(id, { type: "tip", tip, drawBlock: b.draw_block });
        if (tip >= b.draw_block!) { seed = await blockHash(b.draw_block!); if (seed) break; }
        await sleep(2000);
      }
      // 2) rank every held entry by ckb_hash(seed ‖ payment_hash); lowest `seats` win
      const held = q.entriesWith.all(id, "held") as EntryRow[];
      const byHash = new Map(held.map((e) => [e.payment_hash, e]));
      const order = drawOrder(seed, held.map((e) => e.payment_hash));
      const winners: EntryRow[] = [], losers: EntryRow[] = [];
      db.exec("BEGIN");
      order.forEach((o, rank) => {
        const e = byHash.get(o.hash)!;
        const won = rank < b.seats;
        update("entries", e.id, { score: o.score, rank, seat: won ? seatFor(rank) : null });
        (won ? winners : losers).push(e);
      });
      db.exec("COMMIT");
      update("ballots", id, { seed, status: "settling", drawn_at: now(), winners: winners.length });
      this.emit(id, { type: "drawn", seed, winners: winners.length, losers: losers.length });

      // 3) settle winners (preimage goes back along the route) and cancel the rest, all at once
      const t0 = now();
      await Promise.all([
        ...winners.map((e) => this.org.settleInvoice(e.payment_hash, e.preimage).catch((x) => console.error("settle", e.n, x.message))),
        ...losers.map((e) => this.org.cancelInvoice(e.payment_hash).catch((x) => console.error("cancel", e.n, x.message))),
      ]);
      // 4) confirm at each payer: winners see Success + the preimage (their ticket), losers see Failed
      let settleMs = 0, releaseMs = 0, failures = 0;
      let pending = [...winners, ...losers];
      const want = new Map([...winners.map((e) => [e.id, "Success"] as const), ...losers.map((e) => [e.id, "Failed"] as const)]);
      const deadline = now() + 120_000;
      while (pending.length && now() < deadline) {
        await Promise.all(pending.map(async (e) => {
          const p = await this.fans[e.payer as Fan].getPayment(e.payment_hash).catch(() => null);
          if (!p || (p.status !== "Success" && p.status !== "Failed")) return;
          const t = now() - t0;
          if (want.get(e.id) === "Success") {
            settleMs = Math.max(settleMs, t);
            const ok = p.status === "Success" && p.payment_preimage === e.preimage;
            if (!ok) failures++;
            update("entries", e.id, { status: ok ? "won" : "failed", ticket: ok ? p.payment_preimage! : null, done_at: now(), error: ok ? null : "settle did not complete" });
            this.emit(id, { type: "entry", n: e.n, kind: e.kind, status: ok ? "won" : "failed" });
          } else {
            releaseMs = Math.max(releaseMs, t);
            update("entries", e.id, { status: "released", done_at: now() });
            this.emit(id, { type: "entry", n: e.n, kind: e.kind, status: "released" });
          }
          e.status = "won"; // mark resolved locally
        }));
        pending = pending.filter((e) => e.status === "held");
        if (pending.length) await sleep(200);
      }
      failures += pending.length;
      b = this.ballot(id)!;
      const released = (q.entriesWith.all(id, "released") as EntryRow[]).length;
      update("ballots", id, { status: "drawn", settle_ms: settleMs, release_ms: releaseMs, released, failures });
      this.emit(id, { type: "done", settleMs, releaseMs, winners: winners.length, released, failures });
      void this.upkeep(winners).catch((e) => console.error("upkeep", e.message));
    } finally {
      this.drawing.delete(id);
      if (this.ballot(id)?.kind === "rolling") this.ensureRolling();
    }
  }

  /**
   * Demo upkeep, not part of the product: the demo fan nodes are ours, so after a draw the organiser node
   * sends each fan back what its winning entries paid, over Fiber, so the demo can run for weeks.
   */
  private async upkeep(winners: EntryRow[]) {
    const owed = new Map<Fan, bigint>();
    for (const e of winners) {
      const b = this.ballot(e.ballot_id)!;
      owed.set(e.payer as Fan, (owed.get(e.payer as Fan) ?? 0n) + ckb(b.price_ckb));
    }
    // two direct hops, no routing needed: organiser -> hub on the organiser's fullest channel, then hub -> fan
    for (const [fan, amount] of owed) {
      if (!this.readyFans.includes(fan)) continue;
      try {
      const orgChs = (await this.org.listChannels({ pubkey: this.pk.hub })).filter((c) => c.state.state_name === "ChannelReady")
        .sort((a, b) => Number(fromHex(b.local_balance) - fromHex(a.local_balance)));
      await this.direct(this.org, this.hub, this.pk.hub, orgChs[0].channel_outpoint!, amount);
      const fanPk = (await this.fans[fan].nodeInfo()).pubkey;
      await this.direct(this.hub, this.fans[fan], fanPk, this.fanChannel[fan], amount);
      } catch (e: any) { console.error("upkeep", fan, e.message); }
    }
    meta.set("upkeep_at", String(now()));
  }

  private async direct(from: FiberRpc, to: FiberRpc, toPk: string, outpoint: Hex, amount: bigint) {
    const inv = await to.newInvoice({ amount, currency: "Fibt", payment_preimage: randomPreimage(), description: "Truce demo upkeep", expiry: 600 });
    const { router_hops } = await from.buildRouter({ amount, hops_info: [{ pubkey: toPk, channel_outpoint: outpoint }] });
    const p = await from.sendPaymentWithRouter({ router: router_hops, invoice: inv.invoice_address });
    const r = await from.waitPayment(p.payment_hash, { timeoutMs: 30_000, intervalMs: 250 });
    if (r.status !== "Success") throw new Error(`upkeep ${from.name} -> ${to.name}: ${r.status} ${r.failed_error ?? ""}`);
  }

  /** After a restart: reschedule open ballots and finish any draw that was cut off. */
  private async resume() {
    for (const b of q.openBallots.all() as BallotRow[]) {
      if (b.status === "open") this.schedule(b);
      else if (b.status === "closing") { update("ballots", b.id, { status: "open" }); await this.close(b.id); }
      else void this.draw(b.id);
    }
    this.ensureRolling();
  }

  /** A fan changes their mind before the close: the organiser cancels the hold, the money never moved. */
  async leave(e: EntryRow) {
    const b = this.ballot(e.ballot_id)!;
    if (e.status !== "held" || b.status !== "open") throw new HttpError(409, "This hold can't be cancelled now");
    await this.org.cancelInvoice(e.payment_hash);
    update("entries", e.id, { status: "released", done_at: now() });
    this.emit(e.ballot_id, { type: "entry", n: e.n, kind: e.kind, status: "released" });
  }

  // ---------------------------------------------------------------- gate
  admit(raw: string, commit = true) {
    const preimage = raw.replace(/^truce:/, "");
    if (!/^0x[0-9a-f]{64}$/i.test(preimage)) return { ok: false as const, reason: "That isn't a Truce ticket." };
    const e = q.entryByHash.get(paymentHash(preimage.toLowerCase() as Hex)) as EntryRow | undefined;
    if (!e || e.status !== "won") return { ok: false as const, reason: "No winning entry has this secret." };
    const b = this.ballot(e.ballot_id)!;
    if (e.admitted_at) return { ok: false as const, reason: "Already used at the gate", at: e.admitted_at, ballot: b.id, title: b.title, seat: e.seat, hash: e.payment_hash };
    if (commit) update("entries", e.id, { admitted_at: now() });
    return { ok: true as const, admitted: commit, ballot: b.id, title: b.title, seat: e.seat, n: e.n, hash: e.payment_hash };
  }

  // ---------------------------------------------------------------- one entry's hold, as the payer's channel holds it
  // Read straight from the paying node's list_channels: the TLC carrying this payment hash, plus the channel's
  // spendable and locked totals. One read per payer per second at most, however many pages are polling.
  private chanCache = new Map<Fan, { at: number; p: Promise<Channel | null> }>();
  private payerChannel(fan: Fan) {
    const c = this.chanCache.get(fan);
    if (c && now() - c.at < 1000) return c.p;
    const p = this.fans[fan].listChannels()
      .then((cs) => cs.find((x) => x.channel_outpoint === this.fanChannel[fan]) ?? cs.find((x) => x.state.state_name === "ChannelReady") ?? null)
      .catch(() => null);
    this.chanCache.set(fan, { at: now(), p });
    return p;
  }
  async hold(e: EntryRow) {
    const fan = e.payer as Fan;
    if (!this.fans[fan]) return null;
    const ch = await this.payerChannel(fan);
    if (!ch) return null;
    const state = (s: unknown) => (s && typeof s === "object" ? Object.values(s as Record<string, string>)[0] : String(s));
    const t = ch.pending_tlcs.find((x) => x.payment_hash === e.payment_hash);
    const live = ch.pending_tlcs.filter((x) => state(x.status) === "Committed");
    return {
      node: fan, peer: "hub", channel: ch.channel_outpoint ?? ch.channel_id, at: now(),
      // local_balance still counts the amounts held in offered TLCs; they leave it only when a hold settles
      spendable: shannonToCkb(fromHex(ch.local_balance) - fromHex(ch.offered_tlc_balance)), locked: shannonToCkb(fromHex(ch.offered_tlc_balance)), holds: live.length,
      tlc: t ? { id: Number(fromHex(t.id)), amount: shannonToCkb(fromHex(t.amount)), status: state(t.status), expiry: Number(fromHex(t.expiry)) } : null,
    };
  }

  // ---------------------------------------------------------------- network snapshot
  private netCache: { at: number; v: unknown } = { at: 0, v: null };
  async network() {
    if (now() - this.netCache.at < 3000) return this.netCache.v;
    const names = { [this.pk.hub]: "hub", [this.pk.organizer]: "organiser" } as Record<string, string>;
    const side = async (name: string, r: FiberRpc) => (await r.listChannels()).map((c) => ({
      node: name, peer: names[c.pubkey] ?? c.pubkey.slice(0, 8), state: c.state.state_name, outpoint: c.channel_outpoint,
      local: shannonToCkb(fromHex(c.local_balance)), remote: shannonToCkb(fromHex(c.remote_balance)),
      offered: shannonToCkb(fromHex(c.offered_tlc_balance)), received: shannonToCkb(fromHex(c.received_tlc_balance)), tlcs: c.pending_tlcs.length,
    }));
    const [org, ...fans] = await Promise.all([side("organiser", this.org), ...FANS.map((f) => side(f, this.fans[f]))]);
    const v = { organiser: { pubkey: this.pk.organizer, channels: org }, fans: fans.flat(), at: now() };
    this.netCache = { at: now(), v };
    return v;
  }
}
