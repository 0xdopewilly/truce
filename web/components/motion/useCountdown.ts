"use client";
import { useEffect, useState } from "react";
import { fmtCountdown, nextDraw } from "@/lib/demo";

export function useCountdown(target?: number) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  if (now === null) return "--:--:--";
  return fmtCountdown((target ?? nextDraw(now)) - now);
}
