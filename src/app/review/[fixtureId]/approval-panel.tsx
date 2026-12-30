"use client";

import type { DraftField, ReviewedCsvResult } from "@/composition";
import { useState, useSyncExternalStore, useTransition } from "react";
import { exportCsvAction } from "./actions";

const subscribeNever = () => () => {};

function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
}

type Props = { fixtureId: string; skuIndex: number; sku: string; fields: DraftField[] };

export function ApprovalPanel({ fixtureId, skuIndex, sku, fields }: Props) {
  const [approved, setApproved] = useState<ReadonlySet<string>>(new Set());
  const [result, setResult] = useState<ReviewedCsvResult | null>(null);
  const [pending, startTransition] = useTransition();
  const hydrated = useHydrated();
  const remaining = fields.length - approved.size;

  const toggle = (path: string) => {
    setResult(null);
    setApproved((current) => {
      const next = new Set(current);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const exportCsv = () => {
    startTransition(async () => {
      setResult(await exportCsvAction({ fixtureId, skuIndex, approvedPaths: [...approved] }));
    });
  };

  return (
    <section className="card" aria-labelledby="fields-heading">
      <h2 id="fields-heading">Certificate fields for {sku}</h2>
      <p className="muted">
        Approve every field before export. Extracted values show the PDF page and the exact quote
        they came from; importer-entered values have no source in the report and need your
        confirmation.
      </p>
      <div className="overflow-x-auto min-w-0">
        <table>
          <thead>
            <tr>
              <th>Approve</th>
              <th>Field</th>
              <th>Value</th>
              <th>Source (PDF page and verbatim quote)</th>
            </tr>
          </thead>
          <tbody>
            {fields.map((f) => {
              const isApproved = approved.has(f.path);
              return (
                <tr key={f.path} className={isApproved ? "row-approved" : undefined}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`Approve ${f.label}`}
                      checked={isApproved}
                      disabled={!hydrated}
                      onChange={() => toggle(f.path)}
                    />
                  </td>
                  <td>
                    {f.label}
                    <div className="muted mono">{f.path}</div>
                  </td>
                  <td className="break-words">
                    <code className="exact">{f.value === "" ? "(empty)" : f.value}</code>
                    {f.issues.map((issue) => (
                      <div key={issue} className="status status-warn">
                        {issue}
                      </div>
                    ))}
                  </td>
                  <td className="break-words">
                    {f.provenance.kind === "EXTRACTED" ? (
                      <>
                        <span className="status status-info">Page {f.provenance.page}</span>{" "}
                        <span className="quote">“{f.provenance.quote}”</span>
                      </>
                    ) : (
                      <span className="status status-warn">Importer entered (demo value)</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="actions">
        <button type="button" onClick={exportCsv} disabled={!hydrated || remaining > 0 || pending}>
          Sign off and export CSV V3
        </button>
        <span data-testid="approval-count" className="muted">
          {remaining === 0
            ? "All fields approved."
            : `${remaining} of ${fields.length} fields still need approval.`}
        </span>
      </div>
      {result?.ok === true && (
        <output className="alert alert-info">
          <p>
            Signed off. CSV Upload V3 file is ready (doCertify stays false; certify in the CPSC
            Product Registry).
          </p>
          <a
            className="button"
            download={result.filename}
            href={`data:text/csv;charset=utf-8,${encodeURIComponent(result.csv)}`}
          >
            Download {result.filename}
          </a>
          {result.warnings.length > 0 && (
            <ul>
              {result.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
        </output>
      )}
      {result?.ok === false && (
        <div className="alert alert-block" role="alert">
          <p>Export blocked. Fix these before signing off:</p>
          <ul>
            {result.problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
