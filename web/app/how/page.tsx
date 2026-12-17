import Link from "next/link";
import s from "../pages.module.css";
import Shot from "@/components/Shot";

export const metadata = { title: "How the draw works — Truce" };

const STEPS = [
  ["Lock", "Entering places a hold, not a payment.",
    <>Truce&rsquo;s node issues a <code>hold invoice</code>: an invoice that names a payment hash but keeps the secret behind it. Your wallet pays it, and Fiber locks the amount along the route. Nobody can take it, and it can&rsquo;t move until the organiser either reveals the secret (you won) or cancels the invoice (you didn&rsquo;t).</>],
  ["Close", "The list is published before anyone knows the result.",
    <>When entries close, Truce publishes every entry&rsquo;s payment hash, sorted, and names a CKB block a few minutes in the future. That block doesn&rsquo;t exist yet, so nobody, including us, knows the seed while the list can still change.</>],
  ["Draw", "One block hash decides, and anyone can redo it.",
    <>When the block is mined, every entry gets a score: <code>hash(block hash ‖ entry hash)</code>. The lowest scores win, one per seat. Run it yourself on the Verify page with the published list and the block from any CKB explorer, and you get the same seats.</>],
  ["Settle", "Winners pay within seconds. Everyone else is released.",
    <>For every winner the organiser&rsquo;s node calls <code>settle_invoice</code>, which reveals the secret and completes the payment, usually in under a second. Every other hold gets <code>cancel_invoice</code>, and the money is spendable again at once. Nothing was paid, so there is nothing to refund.</>],
  ["Admit", "The secret is the ticket.",
    <>Your wallet learns the payment&rsquo;s secret the moment it settles. At the gate, the scanner hashes it and checks it against the winners list. It works once. A screenshot shared with a friend gets one of you in, not both.</>],
];

const FAQ = [
  ["What if the organiser disappears?", "Every hold has an expiry. If the organiser never settles or cancels, the hold times out and your money unlocks on its own. Truce cancels well before that point anyway."],
  ["Couldn't the organiser pick a convenient block?", "The block is named before the list is final and before it's mined. Grinding a block hash on CKB's proof of work to favour one entry out of thousands isn't a practical attack for a ticket sale."],
  ["Does this stop bots?", "It makes them pay. Every entry locks the full face value, so a farm of a thousand accounts needs a thousand real deposits, all locked until the draw. It doesn't stop a rich buyer; it stops cheap volume."],
  ["What does it cost?", "No fee to enter. Losing entries cost nothing. A winning payment pays Fiber's routing fee, which is a fraction of a cent."],
];

export default function How() {
  return (
    <main className={s.page}>
      <Shot name="draw" />
      <p className={s.kicker}>HOW IT WORKS</p>
      <h1 className={`display ${s.h1}`} data-reveal="light">Five steps,<br />no refunds.</h1>
      <p className={s.lede}>Truce is a ballot built on Fiber&rsquo;s hold invoices. Here&rsquo;s exactly what happens to your money from the moment you enter.</p>
      <div className={s.steps}>
        {STEPS.map(([t, h, d], i) => (
          <section key={t as string} className={s.step} data-reveal="rise">
            <span className={s.stepN}>0{i + 1} · {(t as string).toUpperCase()}</span>
            <h2 className={s.stepT}>{h}</h2>
            <p className={s.stepD}>{d}</p>
          </section>
        ))}
      </div>
      <div className={s.faq}>
        {FAQ.map(([q, a]) => <div key={q} className={s.card} data-reveal="rise"><h3>{q}</h3><p>{a}</p></div>)}
      </div>
      <div style={{ marginTop: "8vh", display: "flex", gap: 14, flexWrap: "wrap" }}>
        <Link href="/b/live" className="btn btn-light">Enter the open ballot <span className="arrow">→</span></Link>
        <Link href="/verify" className="btn btn-ghost">Re-run a draw</Link>
      </div>
    </main>
  );
}
