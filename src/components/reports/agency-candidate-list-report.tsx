"use client";

import { useState } from "react";
import {
  AGENCY_CANDIDATE_FIELDS,
  ALL_AGENCY_CANDIDATE_FIELD_KEYS,
  buildAgencyCandidatePdfUrl,
  type AgencyCandidateFieldKey,
} from "@/lib/agency-candidate-report";
import type { AgencyCandidateReportRow, AgencyOption } from "@/server/agency-candidate-report";

export function AgencyCandidateListReport({
  agencies,
  isScopedAgency,
  initialAgencyId,
  initialFields,
  hasLoaded,
  rows,
}: {
  agencies: AgencyOption[];
  isScopedAgency: boolean;
  initialAgencyId: number | null;
  initialFields: AgencyCandidateFieldKey[];
  hasLoaded: boolean;
  rows: AgencyCandidateReportRow[];
}) {
  const [selectedAgencyId, setSelectedAgencyId] = useState<string>(
    initialAgencyId != null ? String(initialAgencyId) : isScopedAgency && agencies[0] ? String(agencies[0].id) : "",
  );
  const [selectedFields, setSelectedFields] = useState<Set<AgencyCandidateFieldKey>>(
    () => new Set(initialFields.length > 0 ? initialFields : ALL_AGENCY_CANDIDATE_FIELD_KEYS),
  );
  const [error, setError] = useState<string | null>(null);

  const activeColumns = AGENCY_CANDIDATE_FIELDS.filter((col) =>
    (initialFields.length > 0 ? initialFields : ALL_AGENCY_CANDIDATE_FIELD_KEYS).includes(col.key),
  );

  function toggleField(key: AgencyCandidateFieldKey) {
    setSelectedFields((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
    setError(null);
  }

  function handleSelectAll() {
    setSelectedFields(new Set(ALL_AGENCY_CANDIDATE_FIELD_KEYS));
    setError(null);
  }

  function handleClearAll() {
    setSelectedFields(new Set());
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!isScopedAgency && !selectedAgencyId) {
      setError("Please select an agency before loading the report.");
      return;
    }
    if (selectedFields.size === 0) {
      setError("Please select at least one field to display.");
      return;
    }
    setError(null);
    const orderedKeys = ALL_AGENCY_CANDIDATE_FIELD_KEYS.filter((k) => selectedFields.has(k));
    const pdfUrl = buildAgencyCandidatePdfUrl({
      agencyId: selectedAgencyId,
      fields: orderedKeys,
      isScopedAgency,
    });
    window.open(pdfUrl, "_blank", "noopener,noreferrer");
  }

  const lockedAgencyLabel = agencies[0]?.label ?? "My Agency";

  return (
    <div className="space-y-5">
      <form onSubmit={handleSubmit} className="record-card space-y-5 p-5 sm:p-6">
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="report-agency-select" className="block text-[13px] font-semibold text-[var(--rc-heading)]">
              Agency {isScopedAgency ? null : <span className="text-red-600">*</span>}
            </label>
            {isScopedAgency ? (
              <input
                id="report-agency-select"
                type="text"
                readOnly
                value={lockedAgencyLabel}
                className="listing-field mt-1.5 w-full cursor-not-allowed opacity-85"
              />
            ) : (
              <select
                id="report-agency-select"
                value={selectedAgencyId}
                onChange={(e) => {
                  setSelectedAgencyId(e.target.value);
                  setError(null);
                }}
                className="listing-field mt-1.5 w-full"
              >
                <option value="">Select an Agency</option>
                {agencies.map((agency) => (
                  <option key={agency.id} value={String(agency.id)}>
                    {agency.label}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="border-t border-[var(--rc-line)] pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[13px] font-semibold text-[var(--rc-heading)]">Select Report Fields</p>
              <p className="text-[12px] text-[var(--rc-muted)]">
                Choose which columns appear when you click Load Report ({selectedFields.size} of{" "}
                {AGENCY_CANDIDATE_FIELDS.length} selected).
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={handleSelectAll} className="listing-btn">
                Select All
              </button>
              <button type="button" onClick={handleClearAll} className="listing-btn">
                Clear All
              </button>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {AGENCY_CANDIDATE_FIELDS.map((field) => {
              const checked = selectedFields.has(field.key);
              return (
                <label
                  key={field.key}
                  className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-[var(--rc-line)] bg-[var(--rc-soft)] px-3 py-2 text-[13px] text-[var(--rc-heading)] transition hover:border-slate-300"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleField(field.key)}
                    className="h-4 w-4 rounded border-slate-300 text-[#DC2626] focus:ring-[#DC2626]"
                  />
                  <span className="truncate font-medium">{field.label}</span>
                </label>
              );
            })}
          </div>
        </div>

        {error ? (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] font-medium text-red-700">
            {error}
          </p>
        ) : null}

        <div className="flex justify-end border-t border-[var(--rc-line)] pt-4">
          <button type="submit" className="listing-cta">
            Load Report
          </button>
        </div>
      </form>

      {hasLoaded && activeColumns.length > 0 ? (
        <section className="listing">
          <p className="listing-count">
            {rows.length} {rows.length === 1 ? "candidate" : "candidates"} found.
          </p>
          <div className="listing-table-wrap overflow-x-auto">
            <table className="listing-table min-w-full">
              <thead>
                <tr>
                  <th scope="col" className="w-14">SL.</th>
                  {activeColumns.map((col) => (
                    <th key={col.key} scope="col">
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={activeColumns.length + 1} className="listing-empty-cell">
                      <p className="text-[13px] font-medium text-[var(--listing-muted)]">No candidates found</p>
                      <p className="mt-1 text-[12px] text-[var(--listing-faint)]">
                        No candidates are linked to this agency.
                      </p>
                    </td>
                  </tr>
                ) : (
                  rows.map((row, idx) => (
                    <tr key={row.id}>
                      <td className="font-mono text-[12px] tabular-nums">{idx + 1}</td>
                      {activeColumns.map((col) => (
                        <td key={col.key} className={col.mono ? "font-mono text-[12px]" : undefined}>
                          {row[col.key]}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}
