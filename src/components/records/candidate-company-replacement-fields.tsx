"use client";

import { useState } from "react";
import { RoleSelect } from "@/components/records/role-select";
import {
  COMPANY_STATUS_SELECT_OPTIONS,
  isReplaceCompanyStatus,
  normalizeCompanyStatus,
} from "@/lib/candidate-company-status";
import type { FormField } from "@/server/bread-form";

const LONG_LIST = 8;

export function CandidateCompanyReplacementFields({
  companyStatusField,
  replacedByField,
}: {
  companyStatusField: FormField;
  replacedByField: FormField;
}) {
  const [companyStatus, setCompanyStatus] = useState<string>(() => normalizeCompanyStatus(companyStatusField.value));
  const replaceEnabled = isReplaceCompanyStatus(companyStatus);
  const [replacedBy, setReplacedBy] = useState<string>(() =>
    replaceEnabled ? replacedByField.value.trim() : "",
  );

  function handleStatusChange(nextStatus: string) {
    setCompanyStatus(nextStatus);
    if (!isReplaceCompanyStatus(nextStatus)) {
      setReplacedBy("");
    }
  }

  const statusOptions =
    companyStatusField.options.length > 0 ? companyStatusField.options : COMPANY_STATUS_SELECT_OPTIONS;
  const useSearchable = replacedByField.options.length >= LONG_LIST;

  return (
    <>
      <div>
        <label htmlFor="field-company_status" className="record-label">
          {companyStatusField.label}
        </label>
        <select
          id="field-company_status"
          name="company_status"
          value={companyStatus}
          onChange={(event) => handleStatusChange(event.target.value)}
          className="control"
        >
          <option value="">— None —</option>
          {statusOptions.map((option) => (
            <option key={`company_status-${option.value}`} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="field-replaced_by_candidate_id" className="record-label">
          {replacedByField.label}
          {replaceEnabled ? (
            <span className="record-required text-red-600 font-bold ml-1" aria-hidden="true">
              *
            </span>
          ) : null}
        </label>

        {!replaceEnabled ? (
          <input type="hidden" name="replaced_by_candidate_id" value="" />
        ) : null}

        {useSearchable ? (
          <RoleSelect
            id="field-replaced_by_candidate_id"
            name={replaceEnabled ? "replaced_by_candidate_id" : "__replaced_by_candidate_id_disabled"}
            options={replacedByField.options}
            defaultValue={replaceEnabled ? replacedBy : ""}
            value={replaceEnabled ? replacedBy : ""}
            onValueChange={setReplacedBy}
            disabled={!replaceEnabled}
            required={replaceEnabled}
            emptyLabel={replaceEnabled ? "Select replacement candidate" : "— None —"}
            searchPlaceholder={`Search ${replacedByField.label.toLowerCase()}`}
            listLabel={replacedByField.label}
            emptyMessage={`No matching ${replacedByField.label.toLowerCase()}`}
            tone="brand"
          />
        ) : (
          <select
            id="field-replaced_by_candidate_id"
            name={replaceEnabled ? "replaced_by_candidate_id" : "__replaced_by_candidate_id_disabled"}
            value={replaceEnabled ? replacedBy : ""}
            onChange={(event) => setReplacedBy(event.target.value)}
            disabled={!replaceEnabled}
            required={replaceEnabled}
            className={`control${!replaceEnabled ? " cursor-not-allowed opacity-60" : ""}`}
          >
            <option value="">{replaceEnabled ? "Select replacement candidate" : "— None —"}</option>
            {replacedByField.options.map((option) => (
              <option key={`replaced_by_candidate_id-${option.value}`} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        )}
      </div>
    </>
  );
}
