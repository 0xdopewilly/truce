"use client";
import { useCountdown } from "@/components/motion/useCountdown";
export default function LiveClock({ target }: { target?: number }) {
  return <span suppressHydrationWarning>{useCountdown(target)}</span>;
}
