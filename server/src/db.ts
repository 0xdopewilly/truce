// SQLite store (node:sqlite). Preimages live here and nowhere else until a winner is settled.
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const FILE = process.env.TRUCE_DB ?? join(ROOT, "data", "truce.db");
mkdirSync(dirname(FILE), { recursive: true });
export const db = new DatabaseSync(FILE);
db.exec(`
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS ballots (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT NOT NULL, venue TEXT NOT NULL, date_label TEXT NOT NULL,
  seats INTEGER NOT NULL, price_ckb INTEGER NOT NULL, crowd INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL, organiser_key TEXT, created_at INTEGER NOT NULL, close_at INTEGER NOT NULL,
  closed_at INTEGER, list_hash TEXT, entry_count INTEGER, draw_block INTEGER, seed TEXT, drawn_at INTEGER,
  settle_ms INTEGER, release_ms INTEGER, winners INTEGER, released INTEGER, failures INTEGER
);
CREATE TABLE IF NOT EXISTS entries (
  id TEXT PRIMARY KEY, ballot_id TEXT NOT NULL, n INTEGER NOT NULL, kind TEXT NOT NULL, payer TEXT NOT NULL,
  payment_hash TEXT NOT NULL UNIQUE, preimage TEXT NOT NULL, invoice TEXT, token TEXT NOT NULL,
  status TEXT NOT NULL, error TEXT, created_at INTEGER NOT NULL, held_at INTEGER, lock_ms INTEGER,
  score TEXT, rank INTEGER, seat TEXT, done_at INTEGER, ticket TEXT, admitted_at INTEGER
);
CREATE INDEX IF NOT EXISTS entries_ballot ON entries (ballot_id, status);
CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);
`);

export type BallotRow = {
  id: string; kind: "rolling" | "custom"; title: string; venue: string; date_label: string; seats: number; price_ckb: number; crowd: number;
  status: "open" | "closing" | "drawing" | "settling" | "drawn"; organiser_key: string | null; created_at: number; close_at: number;
  closed_at: number | null; list_hash: string | null; entry_count: number | null; draw_block: number | null; seed: string | null;
  drawn_at: number | null; settle_ms: number | null; release_ms: number | null; winners: number | null; released: number | null; failures: number | null;
};
export type EntryRow = {
  id: string; ballot_id: string; n: number; kind: "you" | "crowd"; payer: string; payment_hash: `0x${string}`; preimage: `0x${string}`;
  invoice: string | null; token: string; status: "issued" | "held" | "won" | "released" | "failed"; error: string | null;
  created_at: number; held_at: number | null; lock_ms: number | null; score: string | null; rank: number | null; seat: string | null;
  done_at: number | null; ticket: string | null; admitted_at: number | null;
};

export const q = {
  ballot: db.prepare("SELECT * FROM ballots WHERE id = ?"),
  ballots: db.prepare("SELECT * FROM ballots ORDER BY created_at DESC LIMIT ?"),
  openBallots: db.prepare("SELECT * FROM ballots WHERE status != 'drawn' ORDER BY close_at"),
  insertBallot: db.prepare(`INSERT INTO ballots (id, kind, title, venue, date_label, seats, price_ckb, crowd, status, organiser_key, created_at, close_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?)`),
  entry: db.prepare("SELECT * FROM entries WHERE id = ?"),
  entryByHash: db.prepare("SELECT * FROM entries WHERE payment_hash = ?"),
  entriesOf: db.prepare("SELECT * FROM entries WHERE ballot_id = ? ORDER BY n"),
  entriesWith: db.prepare("SELECT * FROM entries WHERE ballot_id = ? AND status = ? ORDER BY n"),
  insertEntry: db.prepare(`INSERT INTO entries (id, ballot_id, n, kind, payer, payment_hash, preimage, token, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'issued', ?)`),
  nextN: db.prepare("SELECT COALESCE(MAX(n), 0) + 1 AS n FROM entries WHERE ballot_id = ?"),
  counts: db.prepare("SELECT status, COUNT(*) AS c FROM entries WHERE ballot_id = ? GROUP BY status"),
  // holds of ballots still open or drawing; a drawn ballot's leftovers are the reconcile loop's job, and a hold
  // stranded on a channel that was force-closed takes no room on the channels in use
  inflight: db.prepare(`SELECT COUNT(*) AS c FROM entries e JOIN ballots b ON b.id = e.ballot_id
    WHERE e.status IN ('issued', 'held') AND b.status <> 'drawn'`),
  totals: db.prepare(`SELECT
      (SELECT COUNT(*) FROM entries WHERE status IN ('held','won','released')) AS locked,
      (SELECT COUNT(*) FROM entries WHERE status = 'won') AS won,
      (SELECT COUNT(*) FROM entries WHERE status = 'released') AS released,
      (SELECT COUNT(*) FROM ballots WHERE status = 'drawn') AS draws,
      (SELECT COUNT(*) FROM entries WHERE status = 'failed') AS failed`),
  lockStats: db.prepare("SELECT lock_ms FROM entries WHERE lock_ms IS NOT NULL ORDER BY held_at DESC LIMIT 500"),
  getMeta: db.prepare("SELECT v FROM meta WHERE k = ?"),
  setMeta: db.prepare("INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v"),
};

export function update(table: "ballots" | "entries", id: string, fields: Record<string, string | number | null>) {
  const keys = Object.keys(fields);
  if (!keys.length) return;
  db.prepare(`UPDATE ${table} SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`).run(...keys.map((k) => fields[k]), id);
}
export const meta = {
  get: (k: string) => (q.getMeta.get(k) as { v: string } | undefined)?.v,
  set: (k: string, v: string) => q.setMeta.run(k, v),
};
