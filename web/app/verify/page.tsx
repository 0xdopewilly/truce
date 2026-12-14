import s from "../pages.module.css";
import Shot from "@/components/Shot";
import VerifyRun from "./VerifyRun";

export const metadata = { title: "Verify a draw — Truce" };

export default async function Verify({ searchParams }: { searchParams: Promise<{ b?: string }> }) {
  const { b } = await searchParams;
  return (
    <main className={s.page}>
      <Shot name="calm" />
      <p className={s.kicker}>VERIFY</p>
      <h1 className={`display ${s.h1}`} data-reveal="light">Re-run any draw.</h1>
      <p className={s.lede}>Everything a draw depends on is public: the entry list published when entries closed, a CKB block named before it existed, and one rule. Your browser repeats the draw from scratch and fetches the block from a public CKB node, not from us.</p>
      <VerifyRun initial={b ?? null} />
    </main>
  );
}
