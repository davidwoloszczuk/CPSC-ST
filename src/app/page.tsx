import { DEMO_FIXTURES, FTZ_READINESS_DATE, demoWorkspace } from "@/composition";
import Link from "next/link";

export const dynamic = "force-dynamic";

const STATUS_CLASS = {
  Complete: "status status-ok",
  Incomplete: "status status-block",
  "Awaiting Certification": "status status-warn",
} as const;

export default function WorkspacePage() {
  const now = new Date().toISOString();
  const rows = demoWorkspace(now);
  const zoneRows = rows.filter((r) => r.ftz.level !== "NOT_APPLICABLE");
  return (
    <main>
      <span className="badge">16 CFR Part 1110 · Importer-owned data prep</span>
      <h1>CPSC eFiling &amp; TIC Prep Workspace</h1>
      <p className="muted">
        Prepare certificate data, keep each version for 5 years (16 CFR 1110.17), and hand Reference
        IDs to your licensed customs broker. This workspace never classifies goods or files entries.
      </p>

      {zoneRows.length > 0 && (
        <section className="alert" aria-labelledby="ftz-heading">
          <h2 id="ftz-heading">FTZ readiness: {FTZ_READINESS_DATE}</h2>
          <ul>
            {zoneRows.map((r) => (
              <li key={r.version.id}>
                <strong>{r.sku.sku}</strong>:{" "}
                {r.ftz.level === "READY" ? "Ready" : "Action required"}. {r.ftz.messages.join(" ")}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card" aria-labelledby="versions-heading">
        <h2 id="versions-heading">Certificate versions</h2>
        <div className="overflow-x-auto min-w-0">
          <table>
            <thead>
              <tr>
                <th>Product family</th>
                <th>SKU</th>
                <th>Type</th>
                <th>Version ID</th>
                <th>CPSC status</th>
                <th>Certifier</th>
                <th>Test records POC</th>
                <th>FTZ</th>
                <th>Retain until</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.version.id}>
                  <td>{r.family.name}</td>
                  <td>
                    <code className="exact">{r.sku.sku}</code>
                  </td>
                  <td>{r.version.certificateType}</td>
                  <td>
                    <code className="exact">{r.version.versionId}</code>
                  </td>
                  <td>
                    <span className={STATUS_CLASS[r.version.registryStatus]}>
                      {r.version.registryStatus}
                    </span>
                    {r.grace.active && (
                      <div className="status status-warn notice" data-testid="grace-warning">
                        48-hour editing grace period: {Math.floor(r.grace.hoursRemaining)} h left. A
                        CSV upload now updates this version instead of creating a new Version ID.
                      </div>
                    )}
                  </td>
                  <td>
                    {r.version.certifier.name}
                    <div className="muted">
                      <code className="exact">{r.version.certifier.certifierId}</code>
                    </div>
                  </td>
                  <td>{r.version.testRecordsPoc}</td>
                  <td>
                    {r.version.ftz.mode === "NONE"
                      ? "None"
                      : r.version.ftz.mode === "ADMISSION"
                        ? "Admission"
                        : "Withdrawal"}
                  </td>
                  <td>{r.retentionUntil}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card" aria-labelledby="reports-heading">
        <h2 id="reports-heading">Lab reports to review</h2>
        <ul>
          {Object.entries(DEMO_FIXTURES).map(([id, f]) => (
            <li key={id}>
              <Link href={`/review/${id}`}>{f.title}</Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
