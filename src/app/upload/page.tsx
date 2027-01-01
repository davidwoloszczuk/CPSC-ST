import { MAX_PDF_UPLOAD_BYTES, decideVaultAccess, openVaultSession } from "@/composition";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requestCookies } from "../_lib/request-cookies";
import { UploadForm } from "./upload-form";

export const dynamic = "force-dynamic";

export default async function UploadPage() {
  const session = await openVaultSession(requestCookies());
  const access = decideVaultAccess(session.mode.mode, session.identity, "/upload");
  if (access.kind === "redirect") redirect(access.to);
  const drafts = session.store ? await session.store.listDrafts() : [];
  return (
    <main>
      <h1>Upload a lab test report</h1>
      {session.mode.mode === "demo" && (
        <p className="alert" data-testid="demo-upload-notice">
          Demo mode: uploads stay in a temporary in-memory vault on this server and are not saved to
          Supabase.
        </p>
      )}
      <section className="card">
        <p className="muted">
          Text is read straight from the PDF. Every value we find keeps its page number and the
          exact words it came from, and nothing is exported until you approve each field.
          {session.mode.llmEnabled
            ? " Missing fields may get AI suggestions; each one is kept only if its quote is found word for word in the report."
            : ""}
        </p>
        {session.canEdit ? (
          <UploadForm maxMegabytes={MAX_PDF_UPLOAD_BYTES / (1024 * 1024)} />
        ) : (
          <p className="alert">Viewers cannot upload reports to this workspace.</p>
        )}
      </section>
      <section className="card" aria-labelledby="drafts-heading">
        <h2 id="drafts-heading">Drafts in this workspace</h2>
        {drafts.length === 0 ? (
          <p className="muted">No drafts yet.</p>
        ) : (
          <ul>
            {drafts.map((d) => (
              <li key={d.id} className="break-words">
                <Link href={`/upload/${d.id}`}>{d.documentName}</Link>{" "}
                <span className="muted">
                  · {d.certificateType} · {d.pageCount} pages · {d.createdAt.slice(0, 10)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
