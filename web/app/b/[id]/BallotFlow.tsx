"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import s from "./ballot.module.css";
import { goShot, getStage } from "@/lib/stage/store";
import { api, useLive, mine, fmt, secs, short, type Ballot, type Entry, type Event } from "@/lib/api";
import { useMode } from "@/lib/mode";
import Amp from "@/components/Amp";
import LiveClock from "@/components/LiveClock";
import TicketQR from "@/components/TicketQR";
import HoldOnChannel from "@/components/hold/HoldOnChannel";

// a sneaker raffle that holds your card at entry, for comparison with a Fiber hold
const RAFFLE_SRC = "https://blog.footpatrol.com/footpatrol-launches-how-does-pre-auth-work";

type View = "loading" | "offline" | "enter" | "paying" | "locked" | "drawing" | "won" | "released" | "failed" | "results";

const SHOT: Record<View, Parameters<typeof goShot>[0]> = {
  loading: "ballot", offline: "calm", enter: "ballot", paying: "enter", locked: "locked", drawing: "draw",
  won: "ticket", released: "lose", failed: "calm", results: "calm",
};

export default function BallotFlow({ id }: { id: string }) {
  const router = useRouter();
  // "/b/live" resolves to whichever public ballot is open now
  useEffect(() => {
    if (id !== "live") return;
    // keep asking until the open ballot is known: a slow or dropped answer must not strand the page here
    let stop = false;
    void (async () => {
      for (let tries = 1; !stop; tries++) {
        try {
          const r = await api<{ live?: string; ballots?: Ballot[] }>("/ballots");
          const to = r.live ?? r.ballots?.find((b) => b.status === "open")?.id;
          if (to && !stop) { router.replace(`/b/${to}`); return; }
        } catch {}
        await new Promise((res) => setTimeout(res, Math.min(4000, 700 * tries)));
      }
    })();
    return () => { stop = true; };
  }, [id, router]);
  if (id === "live") return <main className={s.wrap}><section className={s.panel}><p className={s.where}>Finding the open ballot…</p></section></main>;
  return <Flow id={id} />;
}

function Flow({ id }: { id: string }) {
  const backup = useMode().mode === "backup";
  const [me, setMe] = useState<{ id: string; token: string } | null>(null);
  const [entering, setEntering] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [tip, setTip] = useState<number | null>(null);
  const [showQR, setShowQR] = useState(false);
  useEffect(() => { const m = mine.for(id); if (m) setMe({ id: m.id, token: m.token }); }, [id]);

  const { data: b, error: bErr } = useLive<Ballot>(`/ballots/${id}`, {
    every: 1500, stream: `/ballots/${id}/events`,
    onEvent: (e: Event) => { if (e.type === "tip" || e.type === "closed") setTip(Number(e.tip)); },
  });
  const [entry, setEntry] = useState<Entry | null>(null);
  useEffect(() => {
    if (!me) { setEntry(null); return; }
    let live = true;
    const load = () => api<Entry>(`/entries/${me.id}`, { key: me.token }).then((e) => live && setEntry(e)).catch(() => {});
    void load();
    const t = setInterval(load, entry?.status === "issued" ? 300 : 1200);
    return () => { live = false; clearInterval(t); };
  }, [me, entry?.status]);

  const view: View = useMemo(() => {
    if (!b) return bErr ? "offline" : "loading";
    if (entering) return "paying";
    if (entry) {
      if (entry.status === "issued") return "paying";
      if (entry.status === "won") return "won";
      if (entry.status === "released") return "released";
      if (entry.status === "failed") return "failed";
      if (entry.status === "held") return b.status === "open" ? "locked" : "drawing";
    }
    if (b.status === "open") return "enter";
    return b.status === "drawn" ? "results" : "drawing";
  }, [b, bErr, entry, entering]);

  // camera follows the story; the draw swings from the overhead "draw" to the beam picking ("drawB") once the seed is in
  useEffect(() => {
    if (view === "drawing" && b?.seed) goShot("drawB", 1.4);
    else goShot(SHOT[view], view === "drawing" ? 1.6 : 2.2);
  }, [view, b?.seed]);

  // the 3D ticket carries the real entry
  const ticketSet = useRef("");
  useEffect(() => {
    if (view !== "won" || !entry || !b || ticketSet.current === entry.id) return;
    ticketSet.current = entry.id;
    getStage()?.setTicket({
      serial: `Nº ${String(entry.n).padStart(3, "0")} · ${short(entry.hash, 4).toUpperCase().replace("0X", "")}`,
      line: `BALLOT ${b.id} · ${b.venue.split(",").pop()!.trim().toUpperCase()} · ${b.date.toUpperCase()}`,
      status: `DRAWN — PAID IN ${secs(b.settleMs).toUpperCase()}`,
      seat: entry.seat ?? "",
    });
  }, [view, entry, b]);

  async function enter() {
    setErr(null); setEntering(true);
    try {
      const e = await api<Entry>(`/ballots/${id}/enter`, { method: "POST" });
      mine.add({ id: e.id, token: e.token!, ballot: id, at: Date.now() });
      setMe({ id: e.id, token: e.token! }); setEntry(e);
    } catch (x) { setErr((x as Error).message); } finally { setEntering(false); }
  }
  async function leave() {
    if (!me) return;
    try { await api(`/entries/${me.id}/leave`, { method: "POST", key: me.token }); } catch (x) { setErr((x as Error).message); }
  }
  const again = () => { if (me) mine.drop(me.id); setMe(null); setEntry(null); setErr(null); };

  const shownTip = tip ?? b?.tip ?? null;
  const closingSoon = b ? b.closeAt - Date.now() < 3500 : false;
  const odds = b ? Math.max(1, Math.round((b.locked + (entry ? 0 : 1)) / Math.max(1, b.seats))) : 4;
  const where = b ? `${b.venue} · ${b.date}` : "";

  return (
    <main className={s.wrap}>
      <section className={s.panel} key={view} data-state={view} aria-live="polite">
        <header className={s.head}>
          <span className={s.chip}><span className={s.dot} aria-hidden="true" />Ballot {id} · {b ? (b.status === "open" ? "open" : b.status === "drawn" ? "drawn" : "drawing") : "…"}</span>
          <span className={s.demo}>{backup ? "CKB testnet · backup mode" : "CKB testnet · Fiber"}</span>
        </header>

        {view === "loading" && <p className={s.where}>Reaching the organiser&rsquo;s Fiber node…</p>}

        {view === "offline" && (
          <>
            <h1 className={`display ${s.title}`}>The live node is resting.</h1>
            <p className={s.body}>Truce runs on our own Fiber nodes on CKB testnet, and they&rsquo;re offline at the moment. Every past draw can still be re-run by hand.</p>
            <div className={s.actionsRow}><Link href="/verify" className="btn btn-ghost">How to verify a draw</Link></div>
          </>
        )}

        {view === "enter" && b && (
          <>
            <p className={s.where}>{where}</p>
            <h1 className={`display ${s.title}`}><Amp text={b.title} /></h1>
            <dl className={s.stats}>
              <div><dt>Locked so far</dt><dd className="led-n">{fmt(b.locked)}</dd></div>
              <div><dt>Seats</dt><dd className="led-n">{fmt(b.seats)}</dd></div>
              <div><dt>Closes in</dt><dd className="led-n"><LiveClock target={b.closeAt} /></dd></div>
            </dl>
            <ol className={s.steps}>
              <li><b>1</b>Your {b.price} CKB is locked in a Fiber hold. Not paid.</li>
              <li><b>2</b>When entries close, a CKB block that doesn&rsquo;t exist yet is named. Its hash picks {b.seats} winners.</li>
              <li><b>3</b>Win and it pays in about a second. Lose and the hold is cancelled. Nothing to refund.</li>
            </ol>
            <div className={s.actions}>
              <button className={`btn btn-light ${s.wide}`} onClick={enter} disabled={closingSoon}>{closingSoon ? "Closing… next ballot opens in a moment" : <>Lock {b.price} CKB to enter <span className="arrow">→</span></>}</button>
              {err && <p className={s.err}>{err}</p>}
              <p className={s.fine}>About 1 in {odds} right now · {backup ? "simulated in this browser, drawn from a real CKB block" : "paid from a demo wallet on testnet"}</p>
            </div>
          </>
        )}

        {view === "paying" && (
          <div className={s.paying}>
            <div className={s.spinner} aria-hidden="true">{[0, 1, 2, 3, 4].map((i) => <i key={i} style={{ ["--i" as string]: i }} />)}</div>
            <h2 className={`display ${s.sub}`}>Placing your hold…</h2>
            <p className={s.body}>{backup ? "Backup mode: this hold is simulated in your browser. Live, the organiser\u2019s node issues a hold invoice and a demo wallet pays it over Fiber, through the hub." : <>The organiser&rsquo;s node issued a hold invoice. Your demo wallet is paying it over Fiber, through the hub. The money locks along the route; nobody can take it yet.</>}</p>
            {entry?.invoice && <code className={s.invoice}>{entry.invoice.slice(0, 26)}…{entry.invoice.slice(-8)}</code>}
          </div>
        )}

        {view === "locked" && b && entry && (
          <>
            <p className={s.where}>You&rsquo;re in. Locked in <b className={s.hl}>{secs(entry.lockMs)}</b>.</p>
            <div className={`led ${s.clock}`}><LiveClock target={b.closeAt} /></div>
            <p className={s.under}>until entries close · {fmt(b.locked)} locked for {fmt(b.seats)} seats</p>
            <div className={s.lockCard}>
              <div className={s.lockTop}>
                <span className={s.padlock} aria-hidden="true"><svg width="18" height="18" viewBox="0 0 18 18"><rect x="3" y="8" width="12" height="8" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M6 8V6a3 3 0 0 1 6 0v2" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg></span>
                <div><div className="led-n" style={{ fontSize: 24 }}>{entry.price} CKB</div><div className={s.muted}>held · still yours</div></div>
              </div>
              <p className={s.body}>{backup ? <>Simulated along {entry.payer} → hub → organiser, the route a live hold takes.</> : <>It&rsquo;s locked along {entry.payer} → hub → organiser.</>} If the draw doesn&rsquo;t pick you, the hold is cancelled on the spot.</p>
              {me && <HoldOnChannel entryId={me.id} token={me.token} phase="locked" price={entry.price} />}
            </div>
            <dl className={s.rows}>
              <div><dt>Entry</dt><dd className="led-n">Nº {String(entry.n).padStart(3, "0")}</dd></div>
              <div><dt>Payment hash</dt><dd className={s.mono}>{short(entry.hash, 8)}</dd></div>
              <div><dt>Hold expires</dt><dd>in 4 h if anything stalls</dd></div>
            </dl>
            <div className={s.actions}>
              <button className={s.textBtn} onClick={leave}>Changed your mind? Cancel the hold now</button>
              {err && <p className={s.err}>{err}</p>}
            </div>
          </>
        )}

        {view === "drawing" && b && (
          <div className={s.drawing}>
            <p className={s.where}>{b.status === "closing" ? "Entries closed. Publishing the list…" : `${fmt(b.entryCount ?? b.locked)} entries locked and published.`}</p>
            <dl className={s.rows}>
              <div><dt>List fingerprint</dt><dd className={s.mono}>{short(b.listHash, 8)}</dd></div>
              <div><dt>Draw block</dt><dd className="led-n">{b.drawBlock ? `#${fmt(b.drawBlock)}` : "naming…"}</dd></div>
              <div><dt>Chain tip</dt><dd className="led-n">{shownTip ? `#${fmt(shownTip)}` : "—"}</dd></div>
            </dl>
            {b.drawBlock && !b.seed && shownTip != null && <Blocks left={Math.max(0, b.drawBlock - shownTip)} />}
            {b.seed ? <code className={s.hash}>{b.seed}</code> : null}
            <h2 className={`display ${s.sub}`}>{b.seed ? "The beam is choosing." : "Waiting for a block nobody has seen."}</h2>
            <p className={s.body}>{b.seed ? `Every entry is scored by ckb_hash(block hash ‖ payment hash). The lowest ${b.seats} win. Anyone can redo it.` : "The block was named after entries closed, so nobody, us included, could know its hash while the list could still change."}</p>
          </div>
        )}

        {view === "won" && b && entry && (
          <>
            <p className={s.where}>Drawn at block #{fmt(b.drawBlock ?? 0)} · rank {(entry.rank ?? 0) + 1} of {fmt(b.entryCount ?? 0)}</p>
            <h1 className={`display ${s.title}`}>Your light<br />was picked.</h1>
            <div className={s.result}>
              <span className={`led-n ${s.red}`}>{secs(b.settleMs)}</span>
              <span>from draw to paid. {backup ? <>In backup mode the settle is simulated; live, {entry.price} CKB settles over Fiber and the payment&rsquo;s secret comes back to your wallet.</> : <>{entry.price} CKB settled over Fiber, and the payment&rsquo;s secret came back to your wallet.</>} That secret is your ticket.</span>
            </div>
            <dl className={s.rows}>
              <div><dt>Seat</dt><dd>{entry.seat}</dd></div>
              <div><dt>Ticket secret</dt><dd className={s.mono}>{short(entry.ticket, 8)}</dd></div>
            </dl>
            <div className={s.others}>{b.released ? <><span className="led-n">{fmt(b.released)}</span> other {b.released === 1 ? "hold was" : "holds were"} cancelled in {secs(b.releaseMs)}. Nobody else paid a thing.</> : <>There were more seats than entries, so every entry in this ballot won.</>}</div>
            <div className={s.actionsRow}>
              <button className={`btn btn-light ${s.grow}`} onClick={() => setShowQR(true)}>Show at the gate</button>
              <Link href={`/verify?b=${b.id}`} className="btn btn-ghost">Verify draw</Link>
            </div>
            <Link href="/b/live" className={s.textBtn} onClick={again}>Enter the next ballot</Link>
          </>
        )}

        {view === "released" && b && entry && (
          <>
            <p className={s.where}>{b.status === "drawn" ? `Drawn at block #${fmt(b.drawBlock ?? 0)}` : "You left the ballot"}</p>
            <h1 className={`display ${s.title}`}>{b.status === "drawn" ? <>Not drawn<br />this time.</> : <>Hold<br />cancelled.</>}</h1>
            <p className={s.body}>Your {entry.price} CKB was never paid. The organiser cancelled the hold{b.releaseMs && b.status === "drawn" ? ` ${secs(b.releaseMs)} after the draw` : ""}, and it&rsquo;s spendable again. There was nothing to refund.</p>
            <dl className={s.rows}>
              <div><dt>Spendable again</dt><dd className="led-n">{entry.price} CKB</dd></div>
              <div><dt>Fees you paid</dt><dd className="led-n">0</dd></div>
              {entry.rank != null && <div><dt>Your rank</dt><dd>{entry.rank + 1} of {fmt(b.entryCount ?? 0)} · top {b.seats} won</dd></div>}
            </dl>
            {me && <HoldOnChannel entryId={me.id} token={me.token} phase="released" price={entry.price} />}
            {b.status === "drawn" && b.releaseMs != null && (
              <p className={s.compare}>A sneaker raffle that holds your card at entry gives losers their money back in <b>3–5 working days</b>. {backup ? <>Live on Fiber it takes about <b>a second</b>.</> : <>This one took <b className="led-n">{secs(b.releaseMs)}</b>.</>} <a href={RAFFLE_SRC} target="_blank" rel="noreferrer">Footpatrol&rsquo;s pre-auth&nbsp;FAQ&nbsp;↗</a></p>
            )}
            <div className={s.actionsRow}>
              <Link href="/b/live" className={`btn btn-light ${s.grow}`} onClick={again}>Try the next ballot</Link>
              {b.status === "drawn" && <Link href={`/verify?b=${b.id}`} className="btn btn-ghost">Check the draw</Link>}
            </div>
          </>
        )}

        {view === "failed" && entry && (
          <>
            <h1 className={`display ${s.title}`}>That hold didn&rsquo;t land.</h1>
            <p className={s.body}>Your wallet&rsquo;s payment failed before it locked ({entry.error?.replace(/^(pay|payer): /, "") ?? "unknown"}), so nothing moved and nothing was taken.</p>
            <div className={s.actionsRow}><button className={`btn btn-light ${s.grow}`} onClick={again}>Try again</button></div>
          </>
        )}

        {view === "results" && b && (
          <>
            <p className={s.where}>{where} · drawn at block #{fmt(b.drawBlock ?? 0)}</p>
            <h1 className={`display ${s.title}`}><Amp text={b.title} /></h1>
            <dl className={s.stats}>
              <div><dt>Locked</dt><dd className="led-n">{fmt(b.entryCount ?? 0)}</dd></div>
              <div><dt>Won · paid in</dt><dd className="led-n">{secs(b.settleMs)}</dd></div>
              <div><dt>Released in</dt><dd className="led-n">{secs(b.releaseMs)}</dd></div>
            </dl>
            <p className={s.body}>{b.winners} winners paid, {fmt(b.released ?? 0)} holds cancelled, {b.failures ?? 0} failures. Nobody was refunded, because nobody who lost ever paid.</p>
            <div className={s.actionsRow}>
              <Link href="/b/live" className={`btn btn-light ${s.grow}`}>Enter the open ballot</Link>
              <Link href={`/verify?b=${b.id}`} className="btn btn-ghost">Re-run this draw</Link>
            </div>
          </>
        )}
      </section>
      <p className={s.footnote}>{backup ? "Backup mode: our Fiber nodes are offline, so this ballot\u2019s holds and payments are simulated in your browser. The draw block, its hash and the scoring are real." : <>Real Fiber hold invoices on CKB testnet. Your entry is paid by one of three demo wallet nodes we run, because browsers can&rsquo;t hold a Fiber channel yet.</>}</p>
      {showQR && entry?.ticket && <TicketQR ticket={entry.ticket} seat={entry.seat} ballot={id} onClose={() => setShowQR(false)} />}
    </main>
  );
}

function Blocks({ left }: { left: number }) {
  return (
    <div className={s.blocks} aria-label={`${left} blocks to go`}>
      {[3, 2, 1].map((i) => <i key={i} data-on={left < i ? "" : undefined} />)}
      <span>{left === 0 ? "block found" : `${left} block${left > 1 ? "s" : ""} to go`}</span>
    </div>
  );
}
