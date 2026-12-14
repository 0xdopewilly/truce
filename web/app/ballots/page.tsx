import s from "../pages.module.css";
import Shot from "@/components/Shot";
import BallotList from "./BallotList";

export const metadata = { title: "Ballots — Truce" };

export default function Ballots() {
  return (
    <main className={s.page}>
      <Shot name="calm" />
      <p className={s.kicker}>BALLOTS</p>
      <h1 className={`display ${s.h1}`} data-reveal="light">Open ballots</h1>
      <p className={s.lede}>A public ballot opens every few minutes on CKB testnet, and organisers can open their own. Getting in early doesn&rsquo;t help and getting in late doesn&rsquo;t hurt: every entry has the same chance.</p>
      <BallotList />
    </main>
  );
}
