"use client";
import Link from "next/link";
import { useEffect, useMemo } from "react";
import qrcode from "qrcode-generator";
import s from "./ticketqr.module.css";

/** The ticket is the payment's preimage, which the winner's own node received when the hold settled. */
export default function TicketQR({ ticket, seat, ballot, onClose }: { ticket: string; seat: string | null; ballot: string; onClose: () => void }) {
  const svg = useMemo(() => {
    const q = qrcode(0, "M");
    q.addData(`truce:${ticket}`);
    q.make();
    return q.createSvgTag({ cellSize: 6, margin: 0, scalable: true });
  }, [ticket]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className={s.scrim} onClick={onClose} role="dialog" aria-modal="true" aria-label="Your ticket">
      <div className={s.card} onClick={(e) => e.stopPropagation()}>
        <div className={s.top}><span>Ballot {ballot}</span><span>ADMIT ONE</span></div>
        <div className={s.qr} dangerouslySetInnerHTML={{ __html: svg }} />
        <p className={s.seat}>{seat}</p>
        <p className={s.note}>This code is the secret Fiber handed your wallet when your payment settled. The gate hashes it and checks the winners list. It works once.</p>
        <div className={s.row}>
          <Link href={`/gate#t=${ticket}`} className="btn btn-light">Try it at the gate</Link>
          <button className="btn btn-ghost" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
