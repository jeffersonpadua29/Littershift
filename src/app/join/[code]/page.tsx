import { JoinScreen } from "@/components/join-screen";

export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <JoinScreen code={code.toUpperCase()} />;
}
