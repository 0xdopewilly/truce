import Desk from "./Desk";
export const metadata = { title: "Organiser desk — Truce" };
export default async function OrganiserPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Desk id={id} />;
}
