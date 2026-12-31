"use client";

import { useFormState, useFormStatus } from "react-dom";
import { type LoginState, sendLinkAction } from "./actions";

const INITIAL: LoginState = { status: "idle", message: "" };

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending}>
      {pending ? "Sending…" : "Email me a sign-in link"}
    </button>
  );
}

export function LoginForm({ next }: { next: string }) {
  const [state, action] = useFormState(sendLinkAction, INITIAL);
  return (
    <form action={action} className="stack">
      <input type="hidden" name="next" value={next} />
      <label htmlFor="email">Work email</label>
      <input id="email" name="email" type="email" autoComplete="email" required maxLength={254} />
      <SubmitButton />
      {state.status === "sent" && <output className="alert alert-info">{state.message}</output>}
      {state.status === "error" && (
        <p className="alert alert-block" role="alert">
          {state.message}
        </p>
      )}
    </form>
  );
}
