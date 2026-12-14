"use client";
import { useCallback, useEffect, useState } from "react";
import s from "./verify.module.css";
import { api, fmt, short, type Ballot } from "@/lib/api";
import { drawOrder, listHash, publicBlockHash } from "@/lib/draw";

type Step = { label: string; detail: string; ok: boolean | null };
type Row = { rank: number; hash: string; score: string; outcome: string; match: boolean };

export default function VerifyRun({ initial }: { initial: string | null }) {
  const [list, setList] = useState<Ballot[]>([]);
  const [id, setId] = useState<string | null>(initial);
  const [steps, setSteps] = useState<Step[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [verdict, setVerdict] = useState<null | boolean>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    api<{ ballots: Ballot[] }>("/ballots").then((r) => {
      const drawn = r.ballots.filter((b) => b.status === "drawn");
      setList(drawn);
      setId((cur) => cur ?? drawn[0]?.id ?? null);
    }).catch((e) => setErr(e.message));
  }, []);

  const run = useCallback(async (bid: string) => {
    setErr(null); setVerdict(null); setRows([]);
    const out: Step[] = [];
    const push = (st: Step) => { out.push(st); setSteps([...out]); };
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    try {
      setSteps([]);
      const b = await api<Ballot>(`/ballots/${bid}?entries`);
      if (b.status !== "drawn" || !b.seed || !b.drawBlock) { setErr(`Ballot ${bid} hasn't drawn yet.`); return; }
      const inList = (b.entries ?? []).filter((e) => e.rank != null);
      const sorted = inList.map((e) => e.hash).sort();
      await wait(250);
      const lh = listHash(sorted);
      push({ label: "Entry list", detail: `${fmt(sorted.length)} payment hashes, sorted. Fingerprint ${short(lh, 6)}`, ok: lh === b.listHash });
      await wait(450);
      const pub = await publicBlockHash(b.drawBlock);
      push({ label: "Seed", detail: pub ? `Block #${fmt(b.drawBlock)} from ${pub.source}: ${short(pub.hash, 6)}` : `Couldn't reach a public CKB node for block #${fmt(b.drawBlock)}`, ok: pub ? pub.hash === b.seed : null });
      await wait(450);
      const t0 = performance.now();
      const order = drawOrder(pub?.hash ?? b.seed, sorted);
      const ms = performance.now() - t0;
      push({ label: "Ranking", detail: `Scored ${fmt(order.length)} entries with ckb_hash(seed ‖ payment hash) in ${ms.toFixed(1)} ms`, ok: true });
      await wait(450);
      const byHash = new Map(inList.map((e) => [e.hash, e]));
      const r: Row[] = order.map((o, i) => {
        const e = byHash.get(o.hash)!;
        const shouldWin = i < b.seats;
        const outcome = e.status === "won" ? "Paid" : e.status === "released" ? "Cancelled" : e.status;
        return { rank: i + 1, hash: o.hash, score: o.score, outcome, match: shouldWin ? e.status === "won" : e.status === "released" };
      });
      const allMatch = r.every((x) => x.match);
      push({ label: "Outcome", detail: allMatch ? `The lowest ${Math.min(b.seats, r.length)} were paid. Every other hold was cancelled.` : `${r.filter((x) => !x.match).length} entries don't match the rule`, ok: allMatch });
      setRows(r);
      setVerdict(allMatch && lh === b.listHash && (!pub || pub.hash === b.seed));
    } catch (e) { setErr((e as Error).message); }
  }, []);

  useEffect(() => { if (id) void run(id); }, [id, run]);

  return (
    <section className={s.wrap}>
      <div className={s.pick}>
        <span>Drawn ballots</span>
        <div className={s.chips}>
          {list.slice(0, 10).map((b) => (
            <button key={b.id} className={s.chip} data-on={b.id === id ? "" : undefined} onClick={() => setId(b.id)}>{b.id}</button>
          ))}
          {!list.length && !err && <span className={s.dim}>loading…</span>}
        </div>
      </div>
      {err && <p className={s.err}>{err}</p>}
      <ol className={s.steps}>
        {steps.map((st, i) => (
          <li key={st.label} className={s.step} style={{ ["--i" as string]: i }}>
            <span className={s.mark} data-ok={st.ok === null ? "unknown" : st.ok ? "yes" : "no"} aria-label={st.ok ? "matches" : "does not match"} />
            <div><b>{st.label}</b><p>{st.detail}</p></div>
          </li>
        ))}
      </ol>
      {verdict !== null && (
        <div className={s.verdict} data-ok={verdict ? "yes" : "no"}>
          <span className="led-n">{verdict ? "MATCH" : "MISMATCH"}</span>
          <p>{verdict ? `Ballot ${id} was drawn exactly as published. Same inputs, same seats, on your machine.` : "Something here doesn't match what Truce published."}</p>
        </div>
      )}
      {rows.length > 0 && (
        <div className={s.table} role="table">
          <div className={s.tr} role="row"><span>Rank</span><span>Payment hash</span><span>Score</span><span>Outcome</span></div>
          {rows.slice(0, 24).map((r) => (
            <div key={r.hash} className={s.tr} role="row" data-win={r.outcome === "Paid" ? "" : undefined}>
              <span className="led-n">{String(r.rank).padStart(2, "0")}</span>
              <span className={s.mono}>{short(r.hash, 8)}</span>
              <span className={s.mono}>{short(r.score, 6)}</span>
              <span>{r.outcome}{r.match ? "" : " ✕"}</span>
            </div>
          ))}
          {rows.length > 24 && <p className={s.dim}>+ {rows.length - 24} more, all cancelled</p>}
        </div>
      )}
    </section>
  );
}
