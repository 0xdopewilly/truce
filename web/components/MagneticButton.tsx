"use client";
import Link from "next/link";
import { useRef } from "react";

/** A link-button that leans toward the pointer and fills from where the pointer entered. */
export default function MagneticButton({ href, className, children }: { href: string; className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLAnchorElement>(null);
  const move = (e: React.PointerEvent) => {
    const el = ref.current!; const r = el.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    el.style.setProperty("--mx", `${x}px`); el.style.setProperty("--my", `${y}px`);
    el.style.transform = `translate(${(x - r.width / 2) * 0.12}px, ${(y - r.height / 2) * 0.22}px)`;
  };
  const leave = () => { if (ref.current) ref.current.style.transform = ""; };
  return <Link ref={ref} href={href} className={className} onPointerMove={move} onPointerLeave={leave}>{children}</Link>;
}
