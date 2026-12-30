import fs from "node:fs";
import path from "node:path";

export function readFeatureMap(): string {
  return fs.readFileSync(path.join(process.cwd(), "docs", "feature-map.md"), "utf8");
}
