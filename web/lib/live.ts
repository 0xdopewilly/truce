"use client";
import { useEffect, useState } from "react";
import { api, type Ballot, type Stats } from "./api";

// One shared poll for the open public ballot + network-wide stats (nav ticker, landing board, menu).
export type Summary = { live: Ballot | null; last: Ballot | null; stats: Stats | null; offline: boolean };
let state: Summary = { live: null, last: null, stats: null, offline: false };
const subs = new Set<(s: Summary) => void>();
let timer: ReturnType<typeof setInterval> | null = null;

async function refresh() {
  try {
    const [list, stats] = await Promise.all([api<{ live: string; ballots: Ballot[] }>("/ballots"), api<Stats>("/stats")]);
    const live = list.ballots.find((b) => b.id === list.live) ?? null;
    const last = list.ballots.find((b) => b.kind === "rolling" && b.status === "drawn") ?? null;
    state = { live, last, stats, offline: false };
  } catch { state = { ...state, offline: true }; }
  subs.forEach((f) => f(state));
}

export function useSummary() {
  const [s, setS] = useState<Summary>(state);
  useEffect(() => {
    subs.add(setS);
    if (!timer) { void refresh(); timer = setInterval(refresh, 4000); }
    return () => { subs.delete(setS); if (!subs.size && timer) { clearInterval(timer); timer = null; } };
  }, []);
  return s;
}
