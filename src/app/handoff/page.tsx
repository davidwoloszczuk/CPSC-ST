import { OPERATOR_RULES, PGA_ESCALATION_STATUSES, demoHandoffs } from "@/composition";

export const dynamic = "force-dynamic";

export default function HandoffPage() {
  const handoffs = demoHandoffs(new Date().toISOString());
  return (
    <main>
      <h1>Broker Handoff Sheet</h1>
      <p className="muted">
        A read-only reference for your licensed customs broker: the 3 Reference PGA IDs (PG14
        Certifier ID, PG02 PRI Product ID, PG02 PRIV Version ID) plus SKU, certificate type, FTZ
        flag and creation date. It is not an entry, a PGA message set, or a customs filing.
      </p>

      <section className="alert alert-info" aria-labelledby="rules-heading">
        <h2 id="rules-heading">Before you hand off</h2>
        <ul>
          <li>{OPERATOR_RULES.referencedProductNotFound.text}</li>
          <li>{OPERATOR_RULES.exactCharacters.text}</li>
          <li>{OPERATOR_RULES.rejectAsWarning.text}</li>
          <li>{OPERATOR_RULES.correctedEntryNoCure.text}</li>
        </ul>
        <p className="muted">
          Escalations that override a prior May Proceed: {PGA_ESCALATION_STATUSES.join(" · ")}.
        </p>
      </section>

      {handoffs.map((h) => (
        <section
          key={h.id}
          className="card"
          aria-labelledby={`handoff-${h.id}`}
          data-testid={`handoff-${h.id}`}
        >
          <h2 id={`handoff-${h.id}`}>
            <code className="exact">{h.sku}</code>{" "}
            <span className={h.result.ok ? "status status-ok" : "status status-block"}>
              {h.version.registryStatus}
            </span>
          </h2>
          {h.result.ok ? (
            <>
              <div className="overflow-x-auto min-w-0">
                <table>
                  <tbody>
                    <tr>
                      <th>PG14 Certifier ID</th>
                      <td>
                        <code className="exact">{h.result.sheet.pg14CertifierId}</code>
                      </td>
                    </tr>
                    <tr>
                      <th>PG02 PRI Product ID</th>
                      <td>
                        <code className="exact">{h.result.sheet.pg02PriProductId}</code>
                      </td>
                    </tr>
                    <tr>
                      <th>PG02 PRIV Version ID</th>
                      <td>
                        <code className="exact">{h.result.sheet.pg02PrivVersionId}</code>
                      </td>
                    </tr>
                    <tr>
                      <th>Type · FTZ · Created</th>
                      <td>
                        {h.result.sheet.certificateType} · {h.result.sheet.ftzFlag} ·{" "}
                        {h.result.sheet.createdOn}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              {h.result.issues.map((issue) => (
                <p key={issue.message} className="alert">
                  {issue.message}
                </p>
              ))}
              <div className="actions">
                <a className="button" href={`/handoff/${h.id}/pdf`} download>
                  Download 1-page PDF
                </a>
                <a className="button button-secondary" href={`/handoff/${h.id}/json`} download>
                  Download JSON
                </a>
              </div>
            </>
          ) : (
            <div className="alert alert-block" role="alert">
              <strong>Handoff blocked.</strong>
              <ul>
                {h.result.issues.map((issue) => (
                  <li key={issue.message}>{issue.message}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      ))}
    </main>
  );
}
