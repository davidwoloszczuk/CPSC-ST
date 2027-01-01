import { decideVaultAccess, loadUploadedDraft, openVaultSession } from "@/composition";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ApprovalPanel } from "../../_components/approval-panel";
import { HazardsTable } from "../../_components/hazards-table";
import { requestCookies } from "../../_lib/request-cookies";
import { exportDraftAction } from "./actions";

export const dynamic = "force-dynamic";

type Props = { params: { draftId: string }; searchParams: { sku?: string } };

export default async function UploadedDraftPage({ params, searchParams }: Props) {
  const session = await openVaultSession(requestCookies());
  const access = decideVaultAccess(
    session.mode.mode,
    session.identity,
    `/upload/${params.draftId}`,
  );
  if (access.kind === "redirect") redirect(access.to);
  if (!session.store) notFound();
  const requested = Number.parseInt(searchParams.sku ?? "0", 10);
  const first = await loadUploadedDraft(session.store, params.draftId, 0);
  if (!first) notFound();
  const skuCount = first.review.skuReviews.length;
  const skuIndex =
    Number.isInteger(requested) && requested >= 0 && requested < skuCount ? requested : 0;
  const page =
    skuIndex === 0 ? first : await loadUploadedDraft(session.store, params.draftId, skuIndex);
  const skuReview = page?.review.skuReviews[skuIndex];
  if (!page || !skuReview) notFound();

  return (
    <main>
      <p>
        <Link href="/upload">← All drafts</Link>
      </p>
      <h1 className="break-words">{page.draft.documentName}</h1>
      <p className="muted">
        {page.review.pageCount} pages · {page.review.certificateType} · uploaded{" "}
        {page.draft.createdAt.slice(0, 10)} · SHA-256{" "}
        <code className="mono break-words">{page.draft.documentSha256.slice(0, 16)}…</code>
      </p>

      {skuCount > 1 && (
        <section className="alert" aria-label="One product per certificate">
          <strong>This report covers {skuCount} products.</strong> CPSC needs one certificate per
          product, so each SKU is reviewed and exported separately.
          <div className="tabs">
            {page.review.skuReviews.map((s, i) => (
              <Link
                key={`${s.sku}:${i}`}
                href={`/upload/${page.draft.id}?sku=${i}`}
                aria-current={i === skuIndex ? "page" : undefined}
              >
                {s.sku}
              </Link>
            ))}
          </div>
        </section>
      )}

      <HazardsTable hazards={page.review.hazards} labIssues={skuReview.labIssues} />

      <ApprovalPanel
        key={`${page.draft.id}:${skuIndex}`}
        sku={page.reviewDraft.sku}
        fields={page.reviewDraft.fields}
        importerEditable={session.canEdit}
        onExport={exportDraftAction.bind(null, { draftId: page.draft.id, skuIndex })}
      />
    </main>
  );
}
