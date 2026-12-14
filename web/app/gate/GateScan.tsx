"use client";
import { useEffect, useRef, useState } from "react";
import s from "./gate.module.css";
import { api, short } from "@/lib/api";
import { ckbHash } from "@/lib/draw";

type Result = { ok: boolean; reason?: string; admitted?: boolean; ballot?: string; title?: string; seat?: string | null; hash?: string; at?: number };
type Detector = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> };

export default function GateScan() {
  const [ticket, setTicket] = useState("");
  const [res, setRes] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [cam, setCam] = useState<"off" | "on" | "none">("off");
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);

  useEffect(() => {
    const m = location.hash.match(/t=(0x[0-9a-fA-F]{64})/);
    if (m) setTicket(m[1]);
    return () => stream.current?.getTracks().forEach((t) => t.stop());
  }, []);

  const clean = ticket.trim().replace(/^truce:/, "");
  const valid = /^0x[0-9a-fA-F]{64}$/.test(clean);
  const hash = valid ? ckbHash(clean.toLowerCase()) : null;

  async function check(admit: boolean, t = clean) {
    setBusy(true); setRes(null);
    try { setRes(await api<Result>("/gate", { method: "POST", json: { ticket: t, admit } })); }
    catch (e) { setRes({ ok: false, reason: (e as Error).message }); }
    finally { setBusy(false); }
  }

  async function scan() {
    const BD = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
    if (!BD || !navigator.mediaDevices) { setCam("none"); return; }
    try {
      const st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      stream.current = st; setCam("on");
      const v = video.current!; v.srcObject = st; await v.play();
      const det = new BD({ formats: ["qr_code"] });
      const tick = async () => {
        if (!stream.current) return;
        const codes = await det.detect(v).catch(() => []);
        const hit = codes.map((c) => c.rawValue).find((x) => /^(truce:)?0x[0-9a-fA-F]{64}$/.test(x));
        if (hit) { setTicket(hit); stop(); void check(true, hit.replace(/^truce:/, "")); return; }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    } catch { setCam("none"); }
  }
  function stop() { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; setCam("off"); }

  return (
    <section className={s.wrap}>
      <div className={s.scanner}>
        <div className={s.view} data-cam={cam}>
          <video ref={video} muted playsInline />
          <i className={s.c1} /><i className={s.c2} /><i className={s.c3} /><i className={s.c4} />
          {cam !== "on" && <button className="btn btn-ghost" onClick={scan}>Scan a ticket</button>}
          {cam === "on" && <span className={s.line} />}
        </div>
        {cam === "none" && <p className={s.dim}>This browser can&rsquo;t scan codes. Paste the ticket secret instead.</p>}
      </div>
      <div className={s.form}>
        <label className={s.label} htmlFor="ticket">Ticket secret</label>
        <input id="ticket" className={s.input} value={ticket} onChange={(e) => { setTicket(e.target.value); setRes(null); }} placeholder="0x… (64 hex characters)" spellCheck={false} autoComplete="off" />
        <p className={s.hash}>{hash ? <>hashes to <span>{short(hash, 10)}</span></> : "The gate never needs your name, only this secret."}</p>
        <div className={s.row}>
          <button className="btn btn-light" disabled={!valid || busy} onClick={() => check(true)}>Admit</button>
          <button className="btn btn-ghost" disabled={!valid || busy} onClick={() => check(false)}>Just check</button>
        </div>
        {res && (
          <div className={s.result} data-ok={res.ok ? "yes" : "no"} key={JSON.stringify(res)}>
            <span className="led-n">{res.ok ? (res.admitted ? "ADMIT ONE" : "VALID") : "NO ENTRY"}</span>
            <p>{res.ok ? `${res.title} · Ballot ${res.ballot} · ${res.seat}` : `${res.reason}${res.at ? ` (${new Date(res.at).toLocaleTimeString()})` : ""}`}</p>
          </div>
        )}
      </div>
    </section>
  );
}
