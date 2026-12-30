import { readFeatureMap } from "@/composition";
import { Markdown } from "./markdown";

export const dynamic = "force-dynamic";

export default function FeatureMapPage() {
  return (
    <main className="card">
      <Markdown source={readFeatureMap()} />
    </main>
  );
}
