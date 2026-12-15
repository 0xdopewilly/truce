"use client";
// Live or backup. Decided once per page load by asking the Truce node for its health; if it doesn't answer
// in time the whole site runs in backup mode (lib/backup.ts) until the next full load.
// ?mode=backup or ?mode=live pins a mode for this tab (handy for testing and for the demo film).
import { useEffect, useState } from "react";

export type Mode = "live" | "backup";
type State = { mode: Mode | null; lost: boolean };
let state: State = { mode: null, lost: false };
const subs = new Set<(s: State) => void>();
const set = (s: Partial<State>) => { state = { ...state, ...s }; subs.forEach((f) => f(state)); };

function pinned(): Mode | null {
  try {
    const q = new URLSearchParams(location.search).get("mode");
    if (q === "backup" || q === "live") sessionStorage.setItem("truce-mode", q);
    if (q === "auto") sessionStorage.removeItem("truce-mode");
    const v = sessionStorage.getItem("truce-mode");
    return v === "backup" || v === "live" ? v : null;
  } catch { return null; }
}

async function check(ms: number) {
  try {
    const r = await fetch("/api/health", { cache: "no-store", signal: AbortSignal.timeout(ms) });
    const j = await r.json();
    return r.ok && j.ok === true;
  } catch { return false; }
}
// one blip (a slow tunnel hop, an API restart) shouldn't put a visitor in backup mode: ask twice before deciding
async function healthy() {
  if (await check(7000)) return true;
  await new Promise((r) => setTimeout(r, 1200));
  return check(6000);
}

let decided: Promise<Mode> | null = null;
export function getMode(): Promise<Mode> {
  decided ??= (async () => pinned() ?? ((await healthy()) ? "live" : "backup"))().then((m) => { set({ mode: m }); return m; });
  return decided;
}

// in live mode, a run of failed calls means the node just went away: offer backup mode instead of errors
let fails: number[] = [];
let checking = false;
export function noteLiveFailure() {
  if (state.mode !== "live" || state.lost || checking) return;
  const t = Date.now();
  fails = [...fails.filter((x) => t - x < 20_000), t];
  if (fails.length < 3) return;
  checking = true;
  void healthy().then((ok) => { if (!ok) set({ lost: true }); fails = []; checking = false; });
}

/** Leave live mode for backup without leaving the page's section. */
export function switchToBackup() {
  try { sessionStorage.setItem("truce-mode", "backup"); } catch {}
  const p = location.pathname;
  location.href = p.startsWith("/b/") ? "/b/live" : p.startsWith("/o/") ? "/organise" : p;
}

export function useMode() {
  const [s, setS] = useState<State>(state);
  useEffect(() => {
    subs.add(setS);
    setS(state);
    void getMode();
    return () => { subs.delete(setS); };
  }, []);
  return s;
}
