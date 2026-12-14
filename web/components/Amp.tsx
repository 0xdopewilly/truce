/** Renders a name with its ampersands set in the text face. */
export default function Amp({ text }: { text: string }) {
  const parts = text.split("&");
  return <>{parts.map((p, i) => <span key={i}>{i > 0 && <span className="amp">&amp;</span>}{p}</span>)}</>;
}
