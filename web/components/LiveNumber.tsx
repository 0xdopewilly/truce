"use client";
import { useEffect, useRef, useState } from "react";

/** A number that rolls from its last value to the new one, like a scoreboard. Counts up from 0 the first time. */
export default function LiveNumber({ value, dp = 0, ms = 900 }: { value: number | null | undefined; dp?: number; ms?: number }) {
  const [v, setV] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    if (value == null) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setV(value); from.current = value; return; }
    const a = from.current, t0 = performance.now();
    const dur = a === 0 ? ms * 1.8 : ms;
    let raf = 0;
    const tick = (t: number) => {
      // rAF stamps can predate t0 by a frame; unclamped, p < 0 makes the ease dip below the start value
      const p = Math.max(0, Math.min(1, (t - t0) / dur));
      const x = a + (value - a) * (1 - Math.pow(1 - p, 4));
      setV(x); from.current = x;
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  if (value == null) return <span>—</span>;
  return <span aria-label={value.toLocaleString("en-US")}>{v.toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp })}</span>;
}
