"use client";
// Says plainly when the site is running without the Fiber nodes (backup mode), or when they just went away.
import { useEffect, useState } from "react";
import { useMode, switchToBackup } from "@/lib/mode";
import s from "./mode.module.css";

const README = "https://github.com/0xdopewilly/truce#if-the-live-node-is-offline";

export default function ModeNotice() {
  const { mode, lost } = useMode();
  const [open, setOpen] = useState(true);
  const fold = (v: boolean) => { setOpen(v); try { sessionStorage.setItem("truce-notice", v ? "open" : "folded"); } catch {} };
  useEffect(() => { try { if (sessionStorage.getItem("truce-notice") === "folded") setOpen(false); } catch {} }, []);
  // said once, then it folds into a chip so it never sits on top of the page for long
  useEffect(() => {
    if (mode !== "backup" || !open) return;
    const t = setTimeout(() => fold(false), 20_000);
    return () => clearTimeout(t);
  }, [mode, open]);

  if (lost) return (
    <aside className={s.card} role="status">
      <p className={s.kicker}><span className={s.lamp} aria-hidden="true" />Live node offline</p>
      <p className={s.text}>The machine running our Fiber nodes just went away. You can keep going in backup mode: same ballot rules, simulated payments, real CKB blocks.</p>
      <button className={s.go} onClick={switchToBackup}>Continue in backup mode <span aria-hidden="true">→</span></button>
    </aside>
  );
  if (mode !== "backup") return null;
  if (!open) return (
    <button className={s.chip} onClick={() => fold(true)} aria-label="Backup mode: what this means">
      <span className={s.lamp} aria-hidden="true" />Backup mode
    </button>
  );
  return (
    <aside className={s.card} role="status">
      <p className={s.kicker}><span className={s.lamp} aria-hidden="true" />Backup mode</p>
      <p className={s.text}>Our Fiber nodes are offline right now, so holds and payments on this site are simulated in your browser. Every draw still uses a real CKB testnet block, and Verify re-runs it against a public node.</p>
      <div className={s.row}>
        <a className={s.link} href={README} target="_blank" rel="noreferrer">What&rsquo;s simulated</a>
        <button className={s.link} onClick={() => fold(false)}>Hide</button>
      </div>
    </aside>
  );
}
