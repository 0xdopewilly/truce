"use client";
import { useSummary } from "@/lib/live";
import { useMode } from "@/lib/mode";
import { fmt, secs } from "@/lib/api";
import LiveNumber from "@/components/LiveNumber";
import LiveClock from "@/components/LiveClock";
import MagneticButton from "@/components/MagneticButton";

const city = (v?: string) => v?.split(",").pop()?.trim() ?? "";

export function LiveKicker() {
  const { live, offline } = useSummary();
  const { mode } = useMode();
  if (offline) return <>Live on CKB testnet · node resting</>;
  const tail = mode === "backup" ? "backup mode" : "CKB testnet";
  return <>{live ? `Ballot ${live.id} is open · ${city(live.venue)} · ${tail}` : `Live on ${tail}`}</>;
}
export function EnterLabel() {
  const { live } = useSummary();
  return <>Enter Ballot {live?.id ?? ""}</>;
}
/** The hero's button goes straight to the open ballot once it's known (/b/live resolves it otherwise). */
export function EnterButton({ className }: { className?: string }) {
  const { live } = useSummary();
  return <MagneticButton href={live ? `/b/${live.id}` : "/b/live"} className={className}><EnterLabel /> <span className="arrow">→</span></MagneticButton>;
}
export function Board({ cls }: { cls: { red: string } }) {
  const { live, stats } = useSummary();
  return (
    <>
      <div><dt>Holds placed on testnet</dt><dd className="led"><LiveNumber value={stats?.locked} /></dd></div>
      <div><dt>Seats won · paid</dt><dd className="led"><LiveNumber value={stats?.won} /></dd></div>
      <div><dt>Next draw in</dt><dd className={`led ${cls.red}`}>{live ? <LiveClock target={live.closeAt} /> : "--:--"}</dd></div>
      <div><dt>Refunds owed to losers</dt><dd className="led">0</dd></div>
    </>
  );
}
// proof chips: live medians from the running node, the spike's numbers until it answers
export function ProofLock() {
  const { stats } = useSummary();
  const { mode } = useMode();
  return <><span className="led-n">{secs(stats?.lockP50Ms)}</span> median time to lock an entry, {mode === "backup" ? "last measured live on Fiber testnet" : "live on Fiber testnet"}</>;
}
export function ProofBlock() {
  const { last } = useSummary();
  return last?.drawBlock ? <>Last draw seeded by CKB block <span className="led-n">#{fmt(last.drawBlock)}</span></> : <>Seeded by a CKB block named before it exists</>;
}
export function ProofSettle() {
  const { stats } = useSummary();
  return <><span className="led-n">{secs(stats?.settleMedianMs)}</span> to settle every winner of a draw (median)</>;
}
export function ProofRelease() {
  const { stats } = useSummary();
  return <><span className="led-n">{fmt(stats?.released ?? 0)}</span> holds cancelled so far, <span className="led-n">{stats ? fmt(stats.refundsOwed) : "—"}</span> refunds</>;
}
