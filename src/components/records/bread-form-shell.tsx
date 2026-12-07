"use client";

import { startTransition, useActionState, useState, type ReactNode } from "react";
import { RecordSaveButton } from "@/components/records/record-save-button";
import { validateCandidateCompanyReplacement } from "@/lib/candidate-company-status";
import { validateCurrencyExchangeRate } from "@/lib/currency-rate";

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
  const [clientError, setClientError] = useState<string | null>(null);
  const activeError = clientError ?? state?.error ?? initialError;

  return (
    <form
      className={className}
      onSubmit={(event) => {
        event.preventDefault();
        const formEl = event.currentTarget;
        const formData = new FormData(formEl);
        const rateControl = formEl.elements.namedItem("exchange_rate");
        const currencyIdControl = formEl.elements.namedItem("currency_id");
        const currencyControl = formEl.elements.namedItem("currency");
        if (rateControl && (currencyIdControl || currencyControl)) {
          const selectEl =
            currencyIdControl instanceof HTMLSelectElement
              ? currencyIdControl
              : currencyControl instanceof HTMLSelectElement
                ? currencyControl
                : null;
          const selectedLabel = selectEl?.selectedOptions?.[0]?.textContent ?? "";
          const check = validateCurrencyExchangeRate({
            currencyId: formData.get("currency_id") != null ? String(formData.get("currency_id")) : null,
            currency: formData.get("currency") != null ? String(formData.get("currency")) : null,
            currencyLabel: selectedLabel,
            exchangeRate: formData.get("exchange_rate") != null ? String(formData.get("exchange_rate")) : null,
          });
          if (!check.ok) {
            setClientError(check.error);
            if (rateControl instanceof HTMLInputElement) rateControl.focus();
            return;
          }
          formData.set("exchange_rate", check.exchangeRate);
        }
        const companyStatusControl = formEl.elements.namedItem("company_status");
        if (companyStatusControl) {
          const rawId = formData.get("id");
          const candidateId = rawId && /^\d+$/.test(String(rawId)) ? Number(rawId) : null;
          const replacementCheck = validateCandidateCompanyReplacement({
            candidateId,
            companyStatus: formData.get("company_status") != null ? String(formData.get("company_status")) : null,
            replacedByCandidateId:
              formData.get("replaced_by_candidate_id") != null ? String(formData.get("replaced_by_candidate_id")) : null,
          });
          if (!replacementCheck.ok) {
            setClientError(replacementCheck.error);
            const target = document.getElementById("field-replaced_by_candidate_id");
            if (target instanceof HTMLElement) target.focus();
            return;
          }
          formData.set("company_status", replacementCheck.companyStatus ?? "");
          formData.set(
            "replaced_by_candidate_id",
            replacementCheck.replacedByCandidateId != null ? String(replacementCheck.replacedByCandidateId) : "",
          );
        }
        setClientError(null);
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
