import s from "../pages.module.css";
import Shot from "@/components/Shot";
import GateScan from "./GateScan";

export const metadata = { title: "Gate — Truce" };

export default function Gate() {
  return (
    <main className={s.page}>
      <Shot name="calm" />
      <p className={s.kicker}>GATE</p>
      <h1 className={`display ${s.h1}`} data-reveal="light">The secret is the ticket.</h1>
      <p className={s.lede}>When a winning hold settles, Fiber hands the payment&rsquo;s secret to the winner&rsquo;s wallet. The gate hashes it and looks for that hash among the winners. No account, no PDF, and it only works once.</p>
      <GateScan />
    </main>
  );
}
