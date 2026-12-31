"use client";

import { useFormState, useFormStatus } from "react-dom";
import { type UploadState, uploadPdfAction } from "./actions";

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending}>
      {pending ? "Reading the report…" : "Upload and extract"}
    </button>
  );
}

export function UploadForm({ maxMegabytes }: { maxMegabytes: number }) {
  const [state, action] = useFormState(uploadPdfAction, { message: "" } as UploadState);
  return (
    <form action={action} className="stack">
      <label htmlFor="file">Lab test report (one PDF, up to {maxMegabytes} MB)</label>
      <input id="file" name="file" type="file" accept="application/pdf,.pdf" required />
      <fieldset>
        <legend>Certificate type</legend>
        <label>
          <input type="radio" name="certificateType" value="CPC" defaultChecked /> CPC (children's
          product)
        </label>
        <label>
          <input type="radio" name="certificateType" value="GCC" /> GCC (general use product)
        </label>
      </fieldset>
      <SubmitButton />
      {state.message && (
        <p className="alert alert-block" role="alert" data-testid="upload-error">
          {state.message}
        </p>
      )}
    </form>
  );
}
