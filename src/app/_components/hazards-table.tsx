import type { ReviewHazard, SkuReview } from "@/composition";

const SEVERITY_CLASS = {
  BLOCKER: "status status-block",
  WARNING: "status status-warn",
  INFO: "status status-info",
} as const;

type Props = { hazards: readonly ReviewHazard[]; labIssues: SkuReview["labIssues"] };

export function HazardsTable({ hazards, labIssues }: Props) {
  return (
    <section className="card" aria-labelledby="hazards-heading">
      <h2 id="hazards-heading">Hazards ({hazards.length + labIssues.length})</h2>
      <div className="overflow-x-auto min-w-0">
        <table>
          <thead>
            <tr>
              <th>Severity</th>
              <th>Finding</th>
              <th>Source</th>
            </tr>
          </thead>
          <tbody>
            {hazards.map((h) => (
              <tr key={`${h.code}:${h.page}:${h.message}`}>
                <td>
                  <span className={SEVERITY_CLASS[h.severity]}>{h.severity}</span>
                  <div className="muted mono">{h.code}</div>
                </td>
                <td>{h.message}</td>
                <td className="break-words">
                  {h.page !== null && <span className="status status-info">Page {h.page}</span>}{" "}
                  {h.quote && <span className="quote">“{h.quote}”</span>}
                </td>
              </tr>
            ))}
            {labIssues.map((issue) => (
              <tr key={`lab:${issue.code}:${issue.message}`}>
                <td>
                  <span className={SEVERITY_CLASS[issue.severity]}>{issue.severity}</span>
                  <div className="muted mono">{issue.code}</div>
                </td>
                <td>{issue.message}</td>
                <td className="muted">Lab Search snapshot</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
