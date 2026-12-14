"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import s from "../pages.module.css";
import { api, organiser } from "@/lib/api";

export default function OrganiseForm() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true); setErr(null);
    try {
      const r = await api<{ id: string; key: string }>("/ballots", { method: "POST", json: {
        title: f.get("title"), venue: f.get("venue"), seats: Number(f.get("seats")), price: Number(f.get("price")),
        crowd: Number(f.get("crowd")), closeIn: Number(f.get("closeIn")) * 60,
      } });
      organiser.set(r.id, r.key);
      router.push(`/o/${r.id}`);
    } catch (x) { setErr((x as Error).message); setBusy(false); }
  }
  return (
    <form className={s.form} onSubmit={submit} data-reveal="rise">
      <label className={`${s.field} ${s.full}`}>Show<input className={s.input} name="title" maxLength={60} defaultValue="Rooftop Sessions" required /></label>
      <label className={`${s.field} ${s.full}`}>Venue<input className={s.input} name="venue" maxLength={60} defaultValue="Glasshouse, Lagos" required /></label>
      <label className={s.field}>Seats<input className={s.input} name="seats" type="number" min={1} max={40} defaultValue={8} required /></label>
      <label className={s.field}>Face value (CKB)<input className={s.input} name="price" type="number" min={1} max={20} defaultValue={10} required /></label>
      <label className={s.field}>Demo crowd (entries)<input className={s.input} name="crowd" type="number" min={0} max={60} defaultValue={36} required /></label>
      <label className={s.field}>Close automatically after (min)<input className={s.input} name="closeIn" type="number" min={1} max={15} defaultValue={5} required /></label>
      <div className={s.formFoot}>
        <p className={s.note}>{err ?? "Testnet limits: up to 40 seats, 20 CKB and 60 demo entries. You can close entries yourself at any time."}</p>
        <button type="submit" className="btn btn-light" disabled={busy}>{busy ? "Opening…" : "Open the ballot"} <span className="arrow">→</span></button>
      </div>
    </form>
  );
}
