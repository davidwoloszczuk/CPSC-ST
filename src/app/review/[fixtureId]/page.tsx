import { DEMO_FIXTURES, loadFixtureReview } from "@/composition";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ApprovalPanel } from "../../_components/approval-panel";
import { HazardsTable } from "../../_components/hazards-table";
import { exportCsvAction } from "./actions";

export const dynamic = "force-dynamic";

type Props = { params: { fixtureId: string }; searchParams: { sku?: string } };

export default async function ReviewPage({ params, searchParams }: Props) {
  const page = await loadFixtureReview(params.fixtureId, new Date().toISOString().slice(0, 10));
  if (!page) notFound();
  const requested = Number.parseInt(searchParams.sku ?? "0", 10);
  const skuIndex = Number.isInteger(requested) && page.drafts[requested] ? requested : 0;
  const draft = page.drafts[skuIndex];
  const skuReview = page.review.skuReviews[skuIndex];
  if (!draft || !skuReview) notFound();

  return (
    <main>
      <div className="tabs" aria-label="Lab reports">
        {Object.entries(DEMO_FIXTURES).map(([id, f]) => (
          <Link
            key={id}
            href={`/review/${id}`}
            aria-current={id === page.fixtureId ? "page" : undefined}
          >
            {f.title}
          </Link>
        ))}
      </div>
      <h1>TIC report review</h1>
      <p className="muted">
        {page.title} · {page.review.pageCount} pages · {page.review.certificateType}. Synthetic
        fixture checked against a synthetic CPSC Lab Search snapshot.
      </p>

      {page.drafts.length > 1 && (
        <section className="alert" aria-label="One product per certificate">
          <strong>This report covers {page.drafts.length} products.</strong> CPSC needs one
          certificate per product, so each SKU is reviewed and exported separately.
          <div className="tabs">
            {page.drafts.map((d, i) => (
              <Link
                key={d.draftId}
                href={`/review/${page.fixtureId}?sku=${i}`}
                aria-current={i === skuIndex ? "page" : undefined}
              >
                {d.sku}
              </Link>
            ))}
          </div>
        </section>
      )}

      <HazardsTable hazards={page.review.hazards} labIssues={skuReview.labIssues} />

      <section className="card" aria-labelledby="citations-heading">
        <h2 id="citations-heading">Citation candidates</h2>
        <p className="muted">
          Only rows the report marks as a verified pass can propose a citation code.
        </p>
        <div className="overflow-x-auto min-w-0">
          <table>
            <thead>
              <tr>
                <th>Code</th>
                <th>Resolution</th>
                <th>Report text</th>
                <th>Source</th>
              </tr>
            </thead>
            <tbody>
              {skuReview.citations.map((c) => (
                <tr key={`${c.code ?? c.resolution}:${c.sourceText}`}>
                  <td>
                    <code>{c.code ?? "none"}</code>{" "}
                    {c.proposed ? (
                      <span className="status status-ok">Proposed</span>
                    ) : (
                      <span className="status status-info">Not proposed</span>
                    )}
                  </td>
                  <td>
                    {c.resolution}
                    <div className="muted">{c.note}</div>
                  </td>
                  <td>{c.sourceText}</td>
                  <td>
                    <span className="status status-info">Page {c.page}</span>{" "}
                    <span className="quote">“{c.quote}”</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <ApprovalPanel
        key={draft.draftId}
        sku={draft.sku}
        fields={draft.fields}
        importerEditable={false}
        onExport={exportCsvAction.bind(null, { fixtureId: page.fixtureId, skuIndex })}
      />
    </main>
  );
}
