import fs from "node:fs";
import path from "node:path";
import { type LabSnapshot, LabSnapshotSchema } from "@/domain";
import { type TicReview, buildTicReview } from "./tic-review";

export const DEMO_FIXTURES = {
  "fixture-a": {
    file: "fixture-a-multi-sku-eurofins-addendum.pdf",
    title: "Fixture A: multi-SKU addendum report",
  },
  "fixture-b": {
    file: "fixture-b-asterisk-screening-retest.pdf",
    title: "Fixture B: asterisk screening with retest",
  },
  "fixture-c": {
    file: "fixture-c-mixed-us-canada-trading-company.pdf",
    title: "Fixture C: mixed US/Canada, trading company",
  },
} as const;

export type DemoFixtureId = keyof typeof DEMO_FIXTURES;

export function isDemoFixtureId(value: string): value is DemoFixtureId {
  return Object.hasOwn(DEMO_FIXTURES, value);
}

const FIXTURE_DIR = path.join(process.cwd(), "tests", "fixtures");

export function loadSyntheticLabSnapshot(): LabSnapshot {
  return LabSnapshotSchema.parse(
    JSON.parse(fs.readFileSync(path.join(FIXTURE_DIR, "lab-snapshot.synthetic.json"), "utf8")),
  );
}

export async function reviewDemoFixture(id: DemoFixtureId, today: string): Promise<TicReview> {
  const bytes = new Uint8Array(fs.readFileSync(path.join(FIXTURE_DIR, DEMO_FIXTURES[id].file)));
  return buildTicReview(id, bytes, {
    certificateType: "CPC",
    labSnapshot: loadSyntheticLabSnapshot(),
    today,
  });
}
