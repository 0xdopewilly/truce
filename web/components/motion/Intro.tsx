"use client";
import { useEffect, useRef, useState } from "react";
import { useSummary } from "@/lib/live";
import s from "./intro.module.css";

// First visit only: the house is dark, the rig's five lamps come on one by one and a scoreboard counts up the real
// number of holds placed so far (from the live stats; if they are slow to arrive, the lamps play without a number).
// Then the curtain lifts and the stadium lights come up behind it.
export default function Intro() {
  const [phase, setPhase] = useState<"on" | "lift" | "gone">("on");
  const [n, setN] = useState<number | null>(null);
  const { stats } = useSummary();
  const target = useRef<number | null>(null);
  target.current = stats?.locked ?? null;
  useEffect(() => {
    if (sessionStorage.getItem("truce-intro") || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setPhase("gone"); return; }
    sessionStorage.setItem("truce-intro", "1");
    let raf = 0;
    const asked = performance.now();
    const begin = () => {
      const to = target.current;
      if (to == null && performance.now() - asked < 1200) { raf = requestAnimationFrame(begin); return; }
      const t0 = performance.now(), dur = to == null ? 900 : 1300;
      const tick = (t: number) => {
        const p = Math.min(1, (t - t0) / dur);
        if (to != null) setN(Math.round(to * (1 - Math.pow(1 - p, 3))));
        if (p < 1) raf = requestAnimationFrame(tick);
        else setTimeout(() => setPhase("lift"), 260);
      };
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(begin);
    return () => cancelAnimationFrame(raf);
  }, []);
  useEffect(() => { if (phase === "lift") { const id = setTimeout(() => setPhase("gone"), 1100); return () => clearTimeout(id); } }, [phase]);
  if (phase === "gone") return null;
  return (
    <div className={s.intro} data-phase={phase} aria-hidden="true">
      <svg className={s.mark} width="56" height="56" viewBox="0 0 24 24">
        {[[4, 4], [12, 4], [20, 4], [12, 12], [12, 20]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2.4" style={{ ["--i" as string]: i }} />)}
      </svg>
      {n != null && <div className={s.count}>{n.toLocaleString("en-US").padStart(6, "0")}</div>}
      <div className={s.cap}>{n != null ? "holds placed on CKB testnet" : "locked, not spent"}</div>
    </div>
  );
}
