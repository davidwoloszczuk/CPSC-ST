import { currentAppMode, safeNextPath } from "@/composition";
import Link from "next/link";
import { LoginForm } from "./login-form";

export const dynamic = "force-dynamic";

type Props = { searchParams: { next?: string; error?: string } };

export default function LoginPage({ searchParams }: Props) {
  const mode = currentAppMode();
  const next = safeNextPath(searchParams.next ?? null);
  return (
    <main>
      <h1>Sign in to your importer workspace</h1>
      {mode.mode === "demo" ? (
        <section className="alert" data-testid="demo-login-notice">
          <p>
            <strong>Demo mode.</strong> Sign-in and the live vault are turned off because Supabase
            is not configured. Uploads go to a temporary in-memory demo vault that is cleared when
            the server restarts.
          </p>
          <p>
            <Link href="/upload">Upload a lab report PDF</Link> or{" "}
            <Link href="/review/fixture-a">review a synthetic fixture</Link>.
          </p>
        </section>
      ) : (
        <section className="card">
          <p className="muted">
            We email you a one-time link. Your drafts, approvals, sign-offs and exports are kept
            only in your own workspace.
          </p>
          {searchParams.error && (
            <p className="alert alert-block" role="alert">
              That sign-in link is invalid or has expired. Request a new one.
            </p>
          )}
          <LoginForm next={next} />
        </section>
      )}
    </main>
  );
}
