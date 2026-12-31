"use client";

import type { DraftField } from "@/composition";
import { useState, useSyncExternalStore, useTransition } from "react";

const subscribeNever = () => () => {};

function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
}

export type ExportRequest = {
  approvedPaths: string[];
  importerValues: Record<string, string>;
};

export type ExportResult =
  | { ok: true; csv: string; filename: string; warnings: string[] }
  | { ok: false; problems: string[] };

type Props = {
  sku: string;
  fields: DraftField[];
  onExport: (request: ExportRequest) => Promise<ExportResult>;
  importerEditable: boolean;
};

export function ApprovalPanel({ sku, fields, onExport, importerEditable }: Props) {
  const [approved, setApproved] = useState<ReadonlySet<string>>(new Set());
  const [importerValues, setImporterValues] = useState<Readonly<Record<string, string>>>({});
  const [result, setResult] = useState<ExportResult | null>(null);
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

  const edit = (path: string, value: string) => {
    setResult(null);
    setImporterValues((current) => ({ ...current, [path]: value }));
    setApproved((current) => {
      if (!current.has(path)) return current;
      const next = new Set(current);
      next.delete(path);
      return next;
    });
  };

  const exportCsv = () => {
    startTransition(async () => {
      setResult(
        await onExport({ approvedPaths: [...approved], importerValues: { ...importerValues } }),
      );
    });
  };

  return (
    <section className="card" aria-labelledby="fields-heading">
      <h2 id="fields-heading">Certificate fields for {sku}</h2>
      <p className="muted">
        Approve every field before export. Extracted values show the PDF page and the exact quote
        they came from and cannot be edited here; importer-entered values have no source in the
        report and need your confirmation.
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
              const editable = importerEditable && f.provenance.kind === "IMPORTER_ENTERED";
              const value = importerValues[f.path] ?? f.value;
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
                    {editable ? (
                      <input
                        type="text"
                        className="field-input"
                        aria-label={`Value for ${f.label}`}
                        value={value}
                        maxLength={5000}
                        disabled={!hydrated}
                        onChange={(event) => edit(f.path, event.target.value)}
                      />
                    ) : (
                      <code className="exact">{f.value === "" ? "(empty)" : f.value}</code>
                    )}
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
                        {f.provenance.origin === "LLM" && (
                          <span className="status status-warn">AI suggestion, quote verified</span>
                        )}{" "}
                        <span className="quote">“{f.provenance.quote}”</span>
                      </>
                    ) : (
                      <span className="status status-warn">
                        {importerEditable ? "Importer entered" : "Importer entered (demo value)"}
                      </span>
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
