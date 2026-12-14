"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import s from "./desk.module.css";
import { goShot } from "@/lib/stage/store";
import { SHOTS } from "@/lib/stage/shots";
import { api, useLive, organiser, fmt, secs, short, type Ballot } from "@/lib/api";
import LiveClock from "@/components/LiveClock";
import Amp from "@/components/Amp";

export default function Desk({ id }: { id: string }) {
  const [key, setKey] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [tip, setTip] = useState<number | null>(null);
  useEffect(() => setKey(organiser.get(id)), [id]);
  const { data: b, error } = useLive<Ballot>(`/ballots/${id}?entries`, {
    every: 1200, stream: `/ballots/${id}/events`,
    onEvent: (e) => { if (e.type === "tip" || e.type === "closed") setTip(Number(e.tip)); },
  });
  const phase = !b ? "load" : b.status === "open" ? "open" : b.status === "drawn" ? "done" : "draw";
  // the organiser watches the house, not a ticket: the "win" light show without the ticket rising
  useEffect(() => { goShot(phase === "open" ? "enter" : phase === "draw" ? (b?.seed ? "drawB" : "draw") : phase === "done" ? { ...SHOTS.win, ticket: 0 } : "ballot", 1.8); }, [phase, b?.seed]);

  async function close() {
    if (!key) return;
    setClosing(true); setErr(null);
    try { await api(`/ballots/${id}/close`, { method: "POST", key }); } catch (e) { setErr((e as Error).message); setClosing(false); }
  }
  const entries = b?.entries ?? [];
  const heldCkb = b ? (b.counts.held * b.price) : 0;

  return (
    <main className={s.wrap}>
      <section className={s.desk}>
        <header className={s.head}>
          <span className={s.chip}><span className={s.dot} data-phase={phase} />Organiser desk · Ballot {id}</span>
          {b && <span className={s.dim}>{b.venue} · {b.date}</span>}
        </header>
        {error && !b && <p className={s.err}>{error}</p>}
        {b && (
          <>
            <h1 className={`display ${s.title}`}><Amp text={b.title} /></h1>
            <dl className={s.board}>
              <div><dt>Locked</dt><dd className="led">{fmt(b.status === "open" ? b.counts.held : b.entryCount ?? 0)}</dd></div>
              <div><dt>Seats</dt><dd className="led">{fmt(b.seats)}</dd></div>
              <div>
                <dt>{phase === "open" ? "Auto-close in" : phase === "draw" ? "Draw block" : "Paid in"}</dt>
                <dd className="led">{phase === "open" ? <LiveClock target={b.closeAt} /> : phase === "draw" ? (b.drawBlock ? `${String(b.drawBlock).slice(-4)}` : "····") : secs(b.settleMs).replace("\u00a0", "")}</dd>
              </div>
            </dl>
            <div className={s.lights} aria-label={`${entries.length} entries`}>
              {entries.map((e) => <i key={e.n} data-s={e.status} data-you={e.kind === "you" ? "" : undefined} title={`Nº ${e.n} · ${e.status}`} />)}
              {Array.from({ length: Math.max(0, 60 - entries.length) }, (_, i) => <i key={`x${i}`} data-s="empty" />)}
            </div>
            <div className={s.legend}><span data-s="held">held</span><span data-s="won">paid</span><span data-s="released">cancelled</span><span data-s="failed">didn&rsquo;t land</span></div>

            {phase === "open" && (
              <div className={s.foot}>
                <p className={s.note}><b className="led-n">{fmt(heldCkb)} CKB</b> held on your node right now. None of it is yours until the draw, and none of it has to be refunded.</p>
                <div className={s.row}>
                  {key ? <button className="btn btn-light" onClick={close} disabled={closing}>{closing ? "Closing…" : "Close entries & draw"} <span className="arrow">→</span></button> : <span className={s.dim}>Only the browser that opened this ballot can close it.</span>}
                  <Link href={`/b/${id}`} className="btn btn-ghost">Enter it yourself</Link>
                </div>
                {err && <p className={s.err}>{err}</p>}
              </div>
            )}
            {phase === "draw" && (
              <dl className={s.rows}>
                <div><dt>List fingerprint</dt><dd className={s.mono}>{short(b.listHash, 8)}</dd></div>
                <div><dt>Draw block</dt><dd className={s.mono}>{b.drawBlock ? `#${fmt(b.drawBlock)}` : "—"}{(tip ?? b.tip) ? ` · tip #${fmt((tip ?? b.tip)!)}` : ""}</dd></div>
                <div><dt>Seed</dt><dd className={s.mono}>{b.seed ? short(b.seed, 8) : "waiting for the block…"}</dd></div>
              </dl>
            )}
            {phase === "done" && (
              <>
                <dl className={s.rows}>
                  <div><dt>Winners settled</dt><dd><span className="led-n">{b.winners}</span> in {secs(b.settleMs)}</dd></div>
                  <div><dt>Holds cancelled</dt><dd>{b.released ? <><span className="led-n">{fmt(b.released)}</span> in {secs(b.releaseMs)}</> : "None, every entry won"}</dd></div>
                  <div><dt>Failures</dt><dd><span className="led-n">{b.failures ?? 0}</span></dd></div>
                  <div><dt>Refunds you owe</dt><dd><span className="led-n">0</span></dd></div>
                </dl>
                <div className={s.row}>
                  <Link href={`/verify?b=${id}`} className="btn btn-light">Re-run the draw</Link>
                  <Link href="/gate" className="btn btn-ghost">Open the gate</Link>
                </div>
              </>
            )}
          </>
        )}
      </section>
    </main>
  );
}
