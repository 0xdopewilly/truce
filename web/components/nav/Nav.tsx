"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import s from "./nav.module.css";
import { borrowShot, pullBeam, returnShot } from "@/lib/stage/store";
import { useCountdown } from "@/components/motion/useCountdown";
import { fmt } from "@/lib/demo";
import { useSummary } from "@/lib/live";
import { useMode } from "@/lib/mode";
import { lenis } from "@/components/motion/SmoothScroll";

const LINKS = [
  { href: "/ballots", label: "Ballots", meta: "Open and recent draws" },
  { href: "/how", label: "How it works", meta: "Lock · draw · settle" },
  { href: "/organise", label: "Organise", meta: "Run your own ballot" },
  { href: "/verify", label: "Verify", meta: "Re-run any draw yourself" },
];

export default function Nav() {
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [condensed, setCondensed] = useState(false);
  const [lamp, setLamp] = useState<number | null>(null);
  const [menuHot, setMenuHot] = useState<number | null>(null);
  const { live, offline } = useSummary();
  const { mode } = useMode();
  const countdown = useCountdown(live?.closeAt ?? undefined);
  const bid = live?.id ?? "···";
  const city = live ? live.venue.split(",").pop()!.trim().toUpperCase() : "";
  const linksRef = useRef<HTMLDivElement>(null);
  const [pool, setPool] = useState<{ x: number; w: number } | null>(null);

  useEffect(() => {
    const on = () => setCondensed(window.scrollY > 24);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  // close the menu on navigation
  useEffect(() => { setOpen(false); }, [path]);

  useEffect(() => {
    const html = document.documentElement;
    if (open) { borrowShot("menu"); lenis?.stop(); html.style.overflow = "hidden"; html.dataset.menu = ""; }
    else { returnShot(); lenis?.start(); html.style.overflow = ""; delete html.dataset.menu; pullBeam(null); setMenuHot(null); }
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open]);

  const hover = useCallback((i: number | null, el?: HTMLElement | null) => {
    setLamp(i);
    if (i === null || !el) { pullBeam(null); return; }
    const r = el.getBoundingClientRect();
    const host = linksRef.current!.getBoundingClientRect();
    setPool({ x: r.left - host.left, w: r.width });
    pullBeam({ x: (r.left + r.width / 2) / window.innerWidth, y: 0.66 });
  }, []);

  const menuHover = (i: number | null) => {
    setMenuHot(i);
    pullBeam(i === null ? null : { x: 0.18 + i * 0.2, y: 0.58 });
  };

  const active = LINKS.findIndex((l) => path.startsWith(l.href));

  return (
    <>
      <header className={s.bar} data-condensed={condensed || undefined} data-open={open || undefined}>
        <div className={s.truss} aria-hidden="true" />
        <Link href="/" className={s.brand} aria-label="Truce, home" onMouseEnter={() => setLamp(-1)} onMouseLeave={() => setLamp(null)}>
          <Mark lit={lamp === -1 || open} />
          <span className={s.word}>TRUCE</span>
        </Link>

        <div className={s.links} ref={linksRef} onMouseLeave={() => hover(null)}>
          <span className={s.pool} data-on={lamp !== null && lamp >= 0 ? "" : undefined} style={pool ? { transform: `translateX(${pool.x}px)`, width: pool.w } : undefined} aria-hidden="true" />
          {LINKS.map((l, i) => (
            <Link key={l.href} href={l.href} className={s.link} data-lit={lamp === i || undefined} data-active={active === i || undefined}
              onMouseEnter={(e) => hover(i, e.currentTarget)} onFocus={(e) => hover(i, e.currentTarget)} onBlur={() => hover(null)}>
              <span className={s.lamp} aria-hidden="true" />
              <span className={s.cone} aria-hidden="true" />
              <span className={s.label}>{l.label}</span>
            </Link>
          ))}
        </div>

        <Link href="/b/live" className={s.board} aria-label={offline ? "Live node offline" : !live ? "Finding the open ballot" : `Ballot ${bid}: draw in ${countdown}`}>
          <span className={s.live} aria-hidden="true" />
          <span className={s.boardTrack} aria-hidden="true">
            {[0, 1].map((k) => (
              <span key={k} className={s.boardRun}>
                {offline ? <>LIVE NODE RESTING · EVERY PAST DRAW CAN BE RE-RUN ON VERIFY ·&nbsp;</> : !live ? <>FINDING THE OPEN BALLOT · FIBER HOLD INVOICES · CKB TESTNET ·&nbsp;</> : <>BALLOT {bid} · {fmt(live?.locked ?? 0)} LOCKED · DRAW IN {countdown} · {city} · {live?.seats ?? 0} SEATS · {mode === "backup" ? "BACKUP MODE" : "CKB TESTNET"} ·&nbsp;</>}
              </span>
            ))}
          </span>
        </Link>

        <button className={s.menuBtn} onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="house-menu">
          <span className={s.menuWord}><span>{open ? "Close" : "Menu"}</span></span>
          <span className={s.menuDots} aria-hidden="true"><i /><i /><i /></span>
        </button>
      </header>

      <div id="house-menu" className={s.house} data-open={open || undefined} aria-hidden={!open} onMouseLeave={() => menuHover(null)}>
        <div className={s.houseRig} aria-hidden="true">
          {LINKS.map((_, i) => <span key={i} className={s.houseLamp} data-hot={menuHot === i || undefined} style={{ ["--i" as string]: i }} />)}
        </div>
        <nav className={s.houseList} aria-label="Main">
          {LINKS.map((l, i) => (
            <a key={l.href} href={l.href} className={s.houseItem} data-hot={menuHot === i || undefined} data-dim={menuHot !== null && menuHot !== i ? "" : undefined}
              style={{ ["--i" as string]: i }} tabIndex={open ? 0 : -1}
              onMouseEnter={() => menuHover(i)} onFocus={() => menuHover(i)}
              onClick={(e) => { e.preventDefault(); router.push(l.href); }}>
              <span className={s.houseIdx}>0{i + 1}</span>
              <span className={s.houseMask}><span className={s.houseLabel}>{l.label}</span></span>
              <span className={s.houseMeta}>{l.meta}</span>
            </a>
          ))}
        </nav>
        <aside className={s.houseSide}>
          <div className={s.sideLabel}>Next draw · Ballot {bid}</div>
          <div className={s.sideClock}>{countdown}</div>
          <div className={s.sideRow}><span>{fmt(live?.locked ?? 0)} locked</span><span>{live?.seats ?? 0} seats</span></div>
          <Link href="/b/live" className={`btn btn-light ${s.sideCta}`} tabIndex={open ? 0 : -1}>Enter Ballot {bid} <span className="arrow">→</span></Link>
        </aside>
      </div>
    </>
  );
}

function Mark({ lit }: { lit: boolean }) {
  // five lamps in a T: the top row of the rig and the one light that got picked
  const pts: [number, number][] = [[4, 4], [12, 4], [20, 4], [12, 12], [12, 20]];
  return (
    <svg className={s.mark} data-lit={lit || undefined} width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
      {pts.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2.4" style={{ ["--i" as string]: i }} />)}
    </svg>
  );
}
