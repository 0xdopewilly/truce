import s from "../pages.module.css";
import Shot from "@/components/Shot";
import OrganiseForm from "./OrganiseForm";

export const metadata = { title: "Organise a ballot — Truce" };

export default function Organise() {
  return (
    <main className={s.page}>
      <Shot name="ballot" />
      <p className={s.kicker}>ORGANISE</p>
      <h1 className={`display ${s.h1}`} data-reveal="light">Open a ballot.</h1>
      <p className={s.lede}>Set the seats and the price. Truce issues a hold invoice for every entry on your Fiber node, names the draw block when you close, settles the winners and cancels everyone else. On this testnet demo, a crowd of demo wallets enters for you.</p>
      <OrganiseForm />
    </main>
  );
}
