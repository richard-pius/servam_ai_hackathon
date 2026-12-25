import { BouncerClient } from "@/components/BouncerClient";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const isMockMode = (process.env.MOCK_MODE ?? "true").toLowerCase() === "true";
  return <BouncerClient isMockMode={isMockMode} />;
}
