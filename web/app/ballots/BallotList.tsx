"use client";
import Link from "next/link";
import s from "../pages.module.css";
import { useLive, fmt, secs, type Ballot } from "@/lib/api";
import LiveClock from "@/components/LiveClock";
import Amp from "@/components/Amp";

export default function BallotList() {
  const { data, error } = useLive<{ live: string; ballots: Ballot[] }>("/ballots", { every: 2500 });
  if (!data) return <div className={s.grid}><div className={`${s.card} ${s.empty}`}>{error ?? "Reaching the organiser's Fiber node…"}</div></div>;
  const open = data.ballots.filter((b) => b.status !== "drawn");
  const drawn = data.ballots.filter((b) => b.status === "drawn").slice(0, 9);
  return (
    <>
      <div className={s.grid}>
        {open.map((b) => (
          <Link key={b.id} href={b.kind === "custom" ? `/o/${b.id}` : `/b/${b.id}`} className={s.card}>
            <div className={s.cardTop}><span className={s.live}>Ballot {b.id} · {b.status === "open" ? "open" : "drawing"}</span><span>{b.kind === "custom" ? "organiser test" : "public"}</span></div>
            <h2 className={s.cardTitle}><Amp text={b.title} /></h2>
            <div className={s.meta}>{b.venue} · {b.price} CKB face value</div>
            <div className={s.row}><span>{fmt(b.locked)} locked</span><span>{fmt(b.seats)} seats</span></div>
            <div className={s.row}><span>{b.status === "open" ? "Closes in" : "Drawing at block"}</span><span className={`led ${s.big}`}>{b.status === "open" ? <LiveClock target={b.closeAt} /> : b.drawBlock ? String(b.drawBlock).slice(-5) : "…"}</span></div>
          </Link>
        ))}
        <Link href="/organise" className={`${s.card} ${s.empty}`}>Running a show? Open your own ballot →</Link>
      </div>
      {drawn.length > 0 && (
        <>
          <h2 className={s.subhead}>Recent draws</h2>
          <div className={s.drawn}>
            {drawn.map((b) => (
              <Link key={b.id} href={`/b/${b.id}`} className={s.drawnRow}>
                <span className="led-n">{b.id}</span>
                <span className={s.drawnTitle}><Amp text={b.title} /></span>
                <span>{fmt(b.entryCount ?? 0)} locked</span>
                <span>{b.winners} paid in {secs(b.settleMs)}</span>
                <span>{fmt(b.released ?? 0)} released in {secs(b.releaseMs)}</span>
                <span className={s.drawnArrow}>→</span>
              </Link>
            ))}
          </div>
        </>
      )}
    </>
  );
}
