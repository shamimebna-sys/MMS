"use client";

import { useState } from "react";
import { RoleSelect } from "@/components/records/role-select";
import {
  COMPANY_STATUS_SELECT_OPTIONS,
  isReplaceCompanyStatus,
  normalizeCompanyStatus,
} from "@/lib/candidate-company-status";
import type { FormChoice, FormField } from "@/server/bread-form";

const LONG_LIST = 8;

export function CandidateCompanyReplacementFields({
  companyStatusField,
  replacedByField,
  isPositionScoped = false,
  scopedCandidates = [],
  scopeResetKey = 0,
}: {
  companyStatusField: FormField;
  replacedByField: FormField;
  isPositionScoped?: boolean;
  scopedCandidates?: FormChoice[];
  scopeResetKey?: number;
}) {
  const [companyStatus, setCompanyStatus] = useState<string>(() => normalizeCompanyStatus(companyStatusField.value));
  const replaceEnabled = isReplaceCompanyStatus(companyStatus);
  const [replacedBy, setReplacedBy] = useState<string>(() =>
    replaceEnabled ? replacedByField.value.trim() : "",
  );
  const canSelectReplacement = replaceEnabled || isPositionScoped;

  const [prevResetKey, setPrevResetKey] = useState(scopeResetKey);
  if (scopeResetKey !== prevResetKey) {
    setPrevResetKey(scopeResetKey);
    if (scopeResetKey > 0) {
      setReplacedBy((prev) =>
        prev && scopedCandidates.some((opt) => opt.value === prev) ? prev : "",
      );
    }
  }

  function handleStatusChange(nextStatus: string) {
    setCompanyStatus(nextStatus);
    if (!isReplaceCompanyStatus(nextStatus)) {
      setReplacedBy("");
    }
  }

  function handleReplacedByChange(nextValue: string) {
    setReplacedBy(nextValue);
    if (nextValue && !isReplaceCompanyStatus(companyStatus)) {
      setCompanyStatus("Replace");
    }
  }

  const statusOptions =
    companyStatusField.options.length > 0 ? companyStatusField.options : COMPANY_STATUS_SELECT_OPTIONS;
  const candidateOptions = isPositionScoped ? scopedCandidates : [];
  const useSearchable = candidateOptions.length >= LONG_LIST;
  const activeReplacedBy = canSelectReplacement ? replacedBy : "";
  const emptyOptionLabel = !isPositionScoped
    ? replaceEnabled
      ? "Select a license position first"
      : "— None —"
    : candidateOptions.length === 0
      ? "—"
      : replaceEnabled
        ? "Select replacement candidate"
        : "— None —";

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

        {!canSelectReplacement ? (
          <input type="hidden" name="replaced_by_candidate_id" value="" />
        ) : null}

        {useSearchable ? (
          <RoleSelect
            id="field-replaced_by_candidate_id"
            name={canSelectReplacement ? "replaced_by_candidate_id" : "__replaced_by_candidate_id_disabled"}
            options={candidateOptions}
            defaultValue={activeReplacedBy}
            value={activeReplacedBy}
            onValueChange={handleReplacedByChange}
            disabled={!canSelectReplacement}
            required={replaceEnabled}
            emptyLabel={emptyOptionLabel}
            searchPlaceholder={`Search ${replacedByField.label.toLowerCase()}`}
            listLabel={replacedByField.label}
            emptyMessage={`No matching ${replacedByField.label.toLowerCase()}`}
            tone="brand"
          />
        ) : (
          <select
            id="field-replaced_by_candidate_id"
            name={canSelectReplacement ? "replaced_by_candidate_id" : "__replaced_by_candidate_id_disabled"}
            value={activeReplacedBy}
            onChange={(event) => handleReplacedByChange(event.target.value)}
            disabled={!canSelectReplacement}
            required={replaceEnabled}
            className={`control${!canSelectReplacement ? " cursor-not-allowed opacity-60" : ""}`}
          >
            <option value="">{emptyOptionLabel}</option>
            {candidateOptions.map((option) => (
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
