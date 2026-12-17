// The gate: a ticket is the winning hold's preimage, it admits once, and nothing else gets in.
// Runs on a throwaway database (TRUCE_DB); no Fiber node is needed.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";

const dir = mkdtempSync(join(tmpdir(), "truce-gate-"));
process.env.TRUCE_DB = join(dir, "gate.db");
const { db } = await import("../src/db.ts");
const { Engine } = await import("../src/engine.ts");
const { ckbHash } = await import("../src/hash.ts");

const secret = () => `0x${randomBytes(32).toString("hex")}`;
const won = secret(), lost = secret(), unknown = secret();
const engine = new Engine();

before(() => {
  const t = Date.now();
  db.prepare(`INSERT INTO ballots (id, kind, title, venue, date_label, seats, price_ckb, status, created_at, close_at) VALUES ('9001', 'custom', 'Gate test', 'Hall', 'Sat', 1, 10, 'drawn', ?, ?)`).run(t, t);
  const add = (id: string, n: number, preimage: string, status: string, seat: string | null) =>
    db.prepare(`INSERT INTO entries (id, ballot_id, n, kind, payer, payment_hash, preimage, token, status, created_at, seat) VALUES (?, '9001', ?, 'crowd', 'fan1', ?, ?, 'tok', ?, ?, ?)`)
      .run(id, n, ckbHash(preimage), preimage, status, t, seat);
  add("w", 1, won, "won", "SEC A · ROW 01 · SEAT 01");
  add("l", 2, lost, "released", null);
});
after(() => { db.close(); rmSync(dir, { recursive: true, force: true }); });

test("a winning ticket checks out without being used up (Just check)", () => {
  const r = engine.admit(`truce:${won}`, false);
  assert.equal(r.ok, true);
  assert.equal(engine.admit(`truce:${won}`, false).ok, true);
});

test("it admits once, then says it was already used", () => {
  const first = engine.admit(`truce:${won}`);
  assert.equal(first.ok, true);
  if (first.ok) assert.equal(first.seat, "SEC A · ROW 01 · SEAT 01");
  const again = engine.admit(won);
  assert.equal(again.ok, false);
  assert.equal(again.reason, "Already used at the gate");
});

test("a losing entry's secret does not get in", () => {
  const r = engine.admit(`truce:${lost}`);
  assert.equal(r.ok, false);
  assert.equal(r.reason, "No winning entry has this secret.");
});

test("an unknown secret, and anything that isn't a ticket, do not get in", () => {
  assert.equal(engine.admit(`truce:${unknown}`).ok, false);
  assert.equal(engine.admit("truce:0x1234").reason, "That isn't a Truce ticket.");
  // the payment hash itself is public (it's on the verify page): showing it is not a ticket
  assert.equal(engine.admit(ckbHash(won)).ok, false);
});
