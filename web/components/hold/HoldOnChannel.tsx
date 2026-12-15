"use client";
// One entry's hold, read from the paying node's own channel: the TLC carrying this entry's payment hash,
// and the channel's spendable and locked totals. Proof that "locked, not spent" is a fact on Fiber, not a label.
import { useEffect, useState } from "react";
import s from "./hold.module.css";
import { api, type Hold } from "@/lib/api";

const ckb = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 3 });
const total = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function HoldOnChannel({ entryId, token, phase, price }: { entryId: string; token: string; phase: "locked" | "released"; price: number }) {
  const [h, setH] = useState<Hold | undefined>(undefined);
  const [beat, setBeat] = useState(0);

  useEffect(() => {
    let live = true, n = 0;
    const read = () => api<Hold>(`/entries/${entryId}/hold`, { key: token })
      .then((v) => { if (!live) return; setH(v); setBeat((b) => b + 1); n++; })
      .catch(() => {});
    void read();
    // while locked, keep watching; once released, read until the TLC has left the channel
    const t = setInterval(() => { if (phase === "released" && n > 10) return clearInterval(t); void read(); }, 2000);
    return () => { live = false; clearInterval(t); };
  }, [entryId, token, phase]);

  if (h === undefined) return <div className={s.box} data-wait><p className={s.head}><span className={s.lamp} />Reading the channel…</p></div>;
  if (h === null) return null;

  const t = h.tlc;
  const removing = t && t.status !== "Committed";
  const gone = phase === "released" && (!t || removing);
  const yours = phase === "locked"
    ? t ? <><b className="led-n">{ckb(t.amount)} CKB</b> <span className={s.tag}>{t.status === "Committed" ? "locked" : t.status}</span></> : <span className={s.dim}>arriving…</span>
    : gone ? <><b className="led-n">0 CKB</b> <span className={s.tag} data-ok>{t ? "releasing" : "gone"}</span></> : <><b className="led-n">{ckb(t!.amount)} CKB</b> <span className={s.tag}>cancelling…</span></>;

  return (
    <div className={s.box} data-phase={phase}>
      <p className={s.head}>
        <span className={s.lamp} key={beat} data-sim={h.simulated ? "" : undefined} />
        <span>On the channel · {h.node} → {h.peer}</span>
        <span className={s.src}>{h.simulated ? "simulated" : "read from the node"}</span>
      </p>
      <dl className={s.grid}>
        <div><dt>Your hold</dt><dd>{yours}</dd></div>
        <div><dt>{h.node}&rsquo;s whole channel</dt><dd><span><b className="led-n">{total(h.spendable)}</b> spendable</span><span><b className="led-n">{total(h.locked)}</b> locked · {h.holds} {h.holds === 1 ? "hold" : "holds"}</span></dd></div>
      </dl>
      <p className={s.note}>
        {h.simulated
          ? <>Backup mode models this. Live, it is read every 2 s from {h.node}&rsquo;s Fiber node: the in-flight payment (TLC) that carries your entry&rsquo;s payment hash.</>
          : phase === "locked"
            ? t ? <>TLC #{t.id}, status <code>{t.status}</code>: your {price} CKB plus the hub&rsquo;s {ckb(Math.max(0, t.amount - price))} CKB fee, which is paid only if you win. The channel totals count every hold on this demo wallet&rsquo;s channel, not only yours.</> : <>Your hold is on its way along the route.</>
            : t ? <>Your entry&rsquo;s TLC #{t.id} is being removed from {h.node}&rsquo;s channel (status <code>{t.status}</code>). Nothing was paid.</>
              : <>Your entry&rsquo;s TLC has left {h.node}&rsquo;s channel, so it no longer counts in the locked total. Nothing was paid.</>}
      </p>
    </div>
  );
}
