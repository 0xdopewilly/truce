import Link from "next/link";
import s from "./landing.module.css";
import ShotTrack from "@/components/motion/ShotTrack";
import CountUp from "@/components/CountUp";
import MagneticButton from "@/components/MagneticButton";
import { LiveKicker, EnterLabel, Board, ProofLock, ProofBlock, ProofSettle, ProofRelease } from "@/components/landing/Live";

const FACTS = [
  { n: 964439, label: "people queued online for one BTS date in Jakarta. Two days sold out in about an hour.", src: "CNN Indonesia, Jun 2026", href: "https://www.cnnindonesia.com/hiburan/20260619120156-227-1370787/war-tiket-konser-bts-jakarta-day-3-antrean-tembus-960-ribu" },
  { n: 5, label: "working days, at worst, before a losing raffle entry gets its card hold back. On Fiber it takes about a second.", src: "Footpatrol, pre-auth FAQ", href: "https://blog.footpatrol.com/footpatrol-launches-how-does-pre-auth-work" },
  { n: 246407, label: "tickets bought by five brokers using 6,345 accounts, per the FTC's case against Ticketmaster.", src: "FTC, 2025", href: "https://www.ftc.gov/node/299426" },
  { n: 3.2, suffix: "%", dp: 1, label: "of adults in Nigeria have a credit card, so “pre-authorise your card” isn't an answer.", src: "World Bank Findex 2025", href: "https://api.worldbank.org/v2/country/IDN;NGA/indicator/fin10?source=28&format=json" },
];

export default function Home() {
  return (
    <main className={s.page}>
      <ShotTrack />

      {/* ------------------------------------------------------------------ hero */}
      <section className={s.hero} data-shot="hero" data-anchor="top">
        <div className={s.heroHead}>
          <p className={s.kicker}><span className={s.dot} aria-hidden="true" /><LiveKicker /></p>
          <h1 className={`display ${s.h1}`} data-reveal="light" style={{ ["--d" as string]: "1.9s" }}>The ticket war<br className={s.brWide} /> ends here.</h1>
        </div>
        <div className={s.heroCopy}>
          <p className={s.lede} data-reveal="rise" style={{ ["--d" as string]: "2.2s" }}>
            Enter a ballot and your money is locked, not spent. When the draw lands, winners pay in a second. Everyone else&rsquo;s money never moved.
          </p>
          <div className={s.ctas} data-reveal="rise" style={{ ["--d" as string]: "2.35s" }}>
            <MagneticButton href="/b/live" className="btn btn-light"><EnterLabel /> <span className="arrow">→</span></MagneticButton>
            <Link href="/how" className="btn btn-ghost">How the draw works</Link>
          </div>
        </div>
        <dl className={s.board} data-reveal="rise" style={{ ["--d" as string]: "2.5s" }}>
          <Board cls={{ red: s.red }} />
        </dl>
        <div className={s.scrollCue} aria-hidden="true"><span /></div>
      </section>

      {/* ------------------------------------------------------------------ the story, told by the camera */}
      <section className={s.beat} data-shot="enter">
        <div className={s.beatCopy}>
          <span className={s.idx}>01</span>
          <h2 className={`display ${s.h2}`} data-reveal="light">Lock it.<br />Don&rsquo;t pay it.</h2>
          <p data-reveal="rise" style={{ ["--d" as string]: "200ms" }}>
            Entering puts a hold on the ticket price inside your own Fiber channel. It&rsquo;s a hold invoice, not a payment: the money
            can&rsquo;t go anywhere until the draw says so. Every entry is a real lock, so a bot farm with a thousand accounts needs a thousand real deposits.
          </p>
          <p className={s.proof} data-reveal="rise" style={{ ["--d" as string]: "320ms" }}><ProofLock /></p>
        </div>
      </section>

      <section className={s.beat} data-shot="draw">
        <div className={`${s.beatCopy} ${s.right}`}>
          <span className={s.idx}>02</span>
          <h2 className={`display ${s.h2}`} data-reveal="light">A draw nobody<br />gets to rig.</h2>
          <p data-reveal="rise" style={{ ["--d" as string]: "200ms" }}>
            When entries close, Truce publishes every entry and names a CKB block that hasn&rsquo;t been mined yet. That block&rsquo;s hash picks the
            winners. Not us, not the promoter, not the fastest bot. Anyone can re-run the draw and get the same seats.
          </p>
          <p className={s.proof} data-reveal="rise" style={{ ["--d" as string]: "320ms" }}><ProofBlock /></p>
        </div>
      </section>
      <section className={s.beatShort} data-shot="drawB" aria-hidden="true" />

      <section className={s.beat} data-shot="win">
        <div className={s.beatCopy}>
          <span className={s.idx}>03</span>
          <h2 className={`display ${s.h2}`} data-reveal="light">Drawn?<br />Paid in a second.</h2>
          <p data-reveal="rise" style={{ ["--d" as string]: "200ms" }}>
            Winning entries settle over Fiber the moment the draw lands. Settling reveals a secret that only the winner&rsquo;s payment unlocks,
            and that secret is your ticket. Show it at the gate: it opens the door once, for one person.
          </p>
          <p className={s.proof} data-reveal="rise" style={{ ["--d" as string]: "320ms" }}><ProofSettle /></p>
        </div>
      </section>

      <section className={s.beat} data-shot="lose">
        <div className={`${s.beatCopy} ${s.right}`}>
          <span className={s.idx}>04</span>
          <h2 className={`display ${s.h2}`} data-reveal="light">Everyone else:<br />nothing happened.</h2>
          <p data-reveal="rise" style={{ ["--d" as string]: "200ms" }}>
            Not drawn? Your hold is cancelled in the same second, and the money is spendable again. There is no refund queue, no
            &ldquo;processing&rdquo;, no support ticket. Nothing was ever paid, so there&rsquo;s nothing to give back.
          </p>
          <p className={s.proof} data-reveal="rise" style={{ ["--d" as string]: "320ms" }}><ProofRelease /></p>
        </div>
      </section>

      {/* ------------------------------------------------------------------ why */}
      <section className={s.why} data-shot="calm">
        <div className={s.whyHead}>
          <h2 className={`display ${s.h2}`} data-reveal="light">Queues reward bots.<br />Refunds punish fans.</h2>
          <p data-reveal="rise">The biggest shows in Lagos and Jakarta sell out to whoever refreshes fastest. Ballots end the race, but they still handle the money badly: hold every entrant&rsquo;s card and the losers wait days to get it back, or charge only the winners and cards fail after the draw. And most fans here don&rsquo;t have a card to hold.</p>
        </div>
        <div className={s.facts}>
          {FACTS.map((f, i) => (
            <a key={f.src} className={s.fact} href={f.href} target="_blank" rel="noreferrer" data-reveal="rise" style={{ ["--d" as string]: `${i * 90}ms` }}>
              <span className={`led ${s.factN}`}><CountUp to={f.n} dp={f.dp} suffix={f.suffix} /></span>
              <span className={s.factL}>{f.label}</span>
              <span className={s.factS}>{f.src} ↗</span>
            </a>
          ))}
        </div>
      </section>

      {/* ------------------------------------------------------------------ organisers */}
      <section className={s.org} data-shot="calm">
        <div className={s.orgCopy}>
          <h2 className={`display ${s.h2}`} data-reveal="light">Run a fair sale<br />from one page.</h2>
          <p data-reveal="rise">Set the seats, the price and the closing time. Share the link. Truce holds every entry, runs the draw from a public block, settles every winning seat to you and hands you a gate scanner that only lets winners in.</p>
          <div className={s.ctas} data-reveal="rise" style={{ ["--d" as string]: "150ms" }}>
            <Link href="/organise" className="btn btn-light">Open a ballot <span className="arrow">→</span></Link>
            <Link href="/verify" className="btn btn-ghost">Verify a draw</Link>
          </div>
        </div>
        <ol className={s.steps}>
          {[
            ["Hold", "Fans lock the face value with a Fiber hold invoice. You see every entry arrive live."],
            ["Draw", "At closing, the entry list is published and a future CKB block is named as the seed."],
            ["Settle", "Winners are settled and paid to you; every other hold is cancelled the same second."],
            ["Admit", "At the door, the payment secret is the ticket. One secret, one person, one scan."],
          ].map(([t, d], i) => (
            <li key={t} data-reveal="rise" style={{ ["--d" as string]: `${i * 90}ms` }}>
              <span className={`led-n ${s.stepN}`}>0{i + 1}</span>
              <span className={s.stepT}>{t}</span>
              <span className={s.stepD}>{d}</span>
            </li>
          ))}
        </ol>
      </section>

      {/* ------------------------------------------------------------------ footer */}
      <footer className={s.footer} data-shot="hero">
        <div className={s.footTop}>
          <p className={s.footLine}>Built on Fiber Network, the payment-channel network on CKB. Running on testnet: no real money moves.</p>
          <nav className={s.footNav} aria-label="Footer">
            <Link href="/ballots">Ballots</Link><Link href="/how">How it works</Link><Link href="/organise">Organise</Link><Link href="/verify">Verify</Link><a href="https://github.com/0xdopewilly/truce" target="_blank" rel="noreferrer">Source</a>
          </nav>
        </div>
        <div className={`display ${s.giant}`} aria-hidden="true">TRUCE</div>
      </footer>
    </main>
  );
}
