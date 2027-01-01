"use client";

import { useFormState, useFormStatus } from "react-dom";
import { type OnboardingState, createWorkspaceAction } from "./actions";

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending}>
      Create workspace
    </button>
  );
}

export function OnboardingForm() {
  const [state, action] = useFormState(createWorkspaceAction, { message: "" } as OnboardingState);
  return (
    <form action={action} className="stack">
      <label htmlFor="name">Importer of record (company name)</label>
      <input id="name" name="name" required maxLength={120} autoComplete="organization" />
      <SubmitButton />
      {state.message && (
        <p className="alert alert-block" role="alert">
          {state.message}
        </p>
      )}
    </form>
  );
}
