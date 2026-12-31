import { decideVaultAccess, openVaultSession } from "@/composition";
import { redirect } from "next/navigation";
import { requestCookies } from "../_lib/request-cookies";
import { OnboardingForm } from "./onboarding-form";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const session = await openVaultSession(requestCookies());
  if (session.mode.mode === "demo") redirect("/upload");
  const access = decideVaultAccess(session.mode.mode, session.identity, "/onboarding");
  if (access.kind === "redirect") redirect(access.to);
  return (
    <main>
      <h1>Create your importer workspace</h1>
      <section className="card">
        <p className="muted">
          Everything you upload, approve and sign off is stored in this workspace only. Other
          importers can never see it.
        </p>
        <OnboardingForm />
      </section>
    </main>
  );
}
