import {
  DEMO_IMPORTER_USER_ID,
  type ReviewDraft,
  buildReviewDraft,
  exportCsvV3,
  signOffDraft,
} from "./draft";
import { DEMO_FIXTURES, type DemoFixtureId, isDemoFixtureId, reviewDemoFixture } from "./fixtures";
import type { TicReview } from "./tic-review";

export type FixtureReviewPage = {
  fixtureId: DemoFixtureId;
  title: string;
  review: TicReview;
  drafts: ReviewDraft[];
};

export async function loadFixtureReview(
  fixtureId: string,
  today: string,
): Promise<FixtureReviewPage | null> {
  if (!isDemoFixtureId(fixtureId)) return null;
  const review = await reviewDemoFixture(fixtureId, today);
  const drafts = review.skuReviews
    .map((_, i) => buildReviewDraft(review, i))
    .filter((d): d is ReviewDraft => d !== null);
  return { fixtureId, title: DEMO_FIXTURES[fixtureId].title, review, drafts };
}

export type ReviewedCsvResult =
  | { ok: true; csv: string; filename: string; warnings: string[] }
  | { ok: false; problems: string[] };

export async function exportReviewedCsv(input: {
  fixtureId: string;
  skuIndex: number;
  approvedPaths: readonly string[];
  now: string;
}): Promise<ReviewedCsvResult> {
  const today = input.now.slice(0, 10);
  const page = await loadFixtureReview(input.fixtureId, today);
  const draft = page?.drafts[input.skuIndex];
  if (!page || !draft) return { ok: false, problems: ["Unknown fixture or SKU."] };
  const signed = signOffDraft(draft, input.approvedPaths, {
    userId: DEMO_IMPORTER_USER_ID,
    at: input.now,
  });
  if (!signed.ok) return signed;
  return exportCsvV3([signed.certificate], {
    today,
    now: input.now,
    filename: `cpsc-csv-v3-${draft.sku.replace(/[^A-Za-z0-9-]+/g, "_")}.csv`,
  });
}
