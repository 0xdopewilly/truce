import BallotFlow from "./BallotFlow";

export default async function BallotPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <BallotFlow id={id} />;
}
