"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { getMode, noteLiveFailure } from "./mode";

export type Counts = { issued: number; held: number; won: number; released: number; failed: number };
export type Ballot = {
  id: string; kind: "rolling" | "custom"; title: string; venue: string; date: string; seats: number; price: number;
  status: "open" | "closing" | "drawing" | "settling" | "drawn"; createdAt: number; closeAt: number; closedAt: number | null;
  locked: number; counts: Counts; listHash: string | null; entryCount: number | null; drawBlock: number | null; seed: string | null;
  drawnAt: number | null; settleMs: number | null; releaseMs: number | null; winners: number | null; released: number | null; failures: number | null;
  blockUrl: string | null; tip?: number | null;
  entries?: { n: number; kind: "you" | "crowd"; status: string; hash: string; lockMs: number | null; rank: number | null; score: string | null }[];
};
export type Entry = {
  id: string; ballot: string; n: number; status: "issued" | "held" | "won" | "released" | "failed"; payer: string; hash: string; invoice: string | null;
  lockMs: number | null; heldAt: number | null; rank: number | null; seat: string | null; score: string | null; error: string | null;
  ticket: string | null; admittedAt: number | null; title: string; venue: string; date: string; price: number; token?: string;
};
/** One entry's hold as the paying node's channel shows it (GET /entries/:id/hold). */
export type Hold = {
  node: string; peer: string; channel: string; at: number; spendable: number; locked: number; holds: number; simulated?: boolean;
  tlc: { id: number; amount: number; status: string; expiry: number } | null;
} | null;
export type Stats = { locked: number; won: number; released: number; draws: number; failed: number; refundsOwed: number; lockP50Ms: number | null; settleMedianMs: number | null; releaseMedianMs: number | null };
export type Event = { ballot: string; at: number; type: string; [k: string]: unknown };

export class ApiError extends Error { constructor(public status: number, message: string) { super(message); } }

export async function api<T>(path: string, init?: RequestInit & { key?: string; json?: unknown }): Promise<T> {
  // backup mode: the same API, answered in this browser (lib/backup.ts), loaded only when it's needed
  if ((await getMode()) === "backup") {
    const { handle, BackupError } = await import("./backup");
    try { return (await handle(init?.method ?? "GET", path, { key: init?.key, json: init?.json })) as T; }
    catch (e) { throw e instanceof BackupError ? new ApiError(e.status, e.message) : new ApiError(500, "Something went wrong in backup mode."); }
  }
  const headers: Record<string, string> = {};
  if (init?.json !== undefined) headers["content-type"] = "application/json";
  if (init?.key) headers.authorization = `Bearer ${init.key}`;
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { ...init, headers, body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body, cache: "no-store" });
  } catch { noteLiveFailure(); throw new ApiError(0, "The Truce node can't be reached right now."); }
  const body = await res.json().catch(() => ({}));
  if (res.status >= 502) noteLiveFailure();
  if (!res.ok) throw new ApiError(res.status, body.error ?? (res.status >= 500 ? "The Truce node is offline right now." : `Request failed (${res.status})`));
  return body as T;
}

// the hosted site reaches the node through a quick tunnel that buffers event streams, so there it just polls
const STREAM = process.env.NEXT_PUBLIC_TRUCE_STREAM !== "off";

/** Polls a resource and refetches at once whenever the ballot's event stream says something changed. */
export function useLive<T>(path: string | null, opts: { every?: number; stream?: string | null; onEvent?: (e: Event) => void } = {}) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const onEvent = useRef(opts.onEvent);
  onEvent.current = opts.onEvent;
  const load = useCallback(async () => {
    if (!path || busy.current) return;
    busy.current = true;
    try { setData(await api<T>(path)); setError(null); } catch (e) { setError((e as Error).message); } finally { busy.current = false; }
  }, [path]);
  useEffect(() => {
    if (!path) return;
    void load();
    const t = setInterval(load, opts.every ?? 2000);
    return () => clearInterval(t);
  }, [path, load, opts.every]);
  useEffect(() => {
    if (!opts.stream || !STREAM || typeof EventSource === "undefined") return;
    let es: EventSource | null = null, gone = false;
    let pending: number | null = null;
    void getMode().then((m) => {
      if (m !== "live" || gone) return; // backup mode has no event stream; polling covers it
      es = new EventSource(`/api${opts.stream}`);
      es.onmessage = (msg) => {
        try { onEvent.current?.(JSON.parse(msg.data)); } catch {}
        if (pending === null) pending = window.setTimeout(() => { pending = null; void load(); }, 120);
      };
    });
    return () => { gone = true; es?.close(); if (pending) clearTimeout(pending); };
  }, [opts.stream, load]);
  return { data, error, reload: load };
}

// my entries live in this browser only: the token is the only key to an entry's private view
const KEY = "truce-entries";
export type Mine = { id: string; token: string; ballot: string; at: number };
export const mine = {
  all(): Mine[] { try { return JSON.parse(localStorage.getItem(KEY) ?? "[]"); } catch { return []; } },
  for(ballot: string) { return this.all().filter((m) => m.ballot === ballot).sort((a, b) => b.at - a.at)[0] ?? null; },
  add(m: Mine) { localStorage.setItem(KEY, JSON.stringify([m, ...this.all()].slice(0, 40))); },
  drop(id: string) { localStorage.setItem(KEY, JSON.stringify(this.all().filter((m) => m.id !== id))); },
};
const OKEY = "truce-organiser";
export const organiser = {
  get(ballot: string): string | null { try { return JSON.parse(localStorage.getItem(OKEY) ?? "{}")[ballot] ?? null; } catch { return null; } },
  set(ballot: string, key: string) { const all = (() => { try { return JSON.parse(localStorage.getItem(OKEY) ?? "{}"); } catch { return {}; } })(); all[ballot] = key; localStorage.setItem(OKEY, JSON.stringify(all)); },
};

export const fmt = (n: number) => n.toLocaleString("en-US");
export const secs = (ms: number | null | undefined) => (ms == null ? "—" : ms < 1000 ? `${(ms / 1000).toFixed(2)}\u00a0s` : `${(ms / 1000).toFixed(1)}\u00a0s`);
export const short = (h: string | null | undefined, n = 6) => (h ? `${h.slice(0, 2 + n)}…${h.slice(-n)}` : "—");
