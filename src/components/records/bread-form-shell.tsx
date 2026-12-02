"use client";

import { startTransition, useActionState, type ReactNode } from "react";
import { RecordSaveButton } from "@/components/records/record-save-button";

export type FormActionState = { error?: string };

export function BreadFormShell({
  action,
  initialError,
  className,
  bodyClassName,
  alertClassName = "record-alert form-modal-alert",
  footerClassName,
  backHref,
  premium = false,
  hiddenInputs,
  children,
}: {
  action: (state: FormActionState | undefined, formData: FormData) => Promise<FormActionState>;
  initialError?: string;
  className?: string;
  bodyClassName?: string;
  alertClassName?: string;
  footerClassName?: string;
  backHref: string;
  premium?: boolean;
  hiddenInputs?: ReactNode;
  children: ReactNode;
}) {
  const [state, submit, pending] = useActionState(action, { error: initialError });
  const activeError = state?.error ?? initialError;

  return (
    <form
      className={className}
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        startTransition(() => {
          submit(formData);
        });
      }}
    >
      {hiddenInputs}
      <div className={bodyClassName}>
        {activeError ? (
          <p className={alertClassName} role="alert">
            {activeError}
          </p>
        ) : null}
        {children}
      </div>
      <div className={footerClassName}>
        <a href={backHref} className="listing-btn">
          Cancel
        </a>
        {premium ? (
          <RecordSaveButton pending={pending} />
        ) : (
          <button type="submit" className="record-save" disabled={pending} aria-busy={pending}>
            {pending ? "Saving…" : "Save"}
          </button>
        )}
      </div>
    </form>
  );
}
