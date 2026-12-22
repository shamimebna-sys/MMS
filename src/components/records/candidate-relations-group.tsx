"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { CandidateCompanyLicenseFields } from "@/components/records/candidate-company-license-fields";
import { CandidateCompanyReplacementFields } from "@/components/records/candidate-company-replacement-fields";
import type { FormChoice, FormField } from "@/server/bread-form";
import type { CandidateReplacementHistoryEntry } from "@/server/candidate-history";

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso || "—";
  return new Intl.DateTimeFormat("en-GB", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

function candidateLabel(code: string, name: string, id: number): string {
  const cleanCode = code.trim();
  const cleanName = name.trim() || (id > 0 ? `Candidate #${id}` : "—");
  return cleanCode ? `(${cleanCode}) ${cleanName}` : cleanName;
}

export function CandidateRelationsGroup({
  candidateId,
  leadingNodes,
  companyField,
  positionField,
  betweenNodes,
  companyStatusField,
  replacedByField,
  trailingNodes,
  replacementHistory,
}: {
  candidateId?: number;
  leadingNodes: ReactNode;
  companyField: FormField;
  positionField: FormField;
  betweenNodes: ReactNode;
  companyStatusField: FormField;
  replacedByField: FormField;
  trailingNodes: ReactNode;
  replacementHistory?: CandidateReplacementHistoryEntry[];
}) {
  const [scope, setScope] = useState<{
    scoped: boolean;
    candidates: FormChoice[];
    resetKey: number;
  }>({
    scoped: false,
    candidates: [],
    resetKey: 0,
  });

  return (
    <>
      {leadingNodes}
      <CandidateCompanyLicenseFields
        companyField={companyField}
        positionField={positionField}
        excludeCandidateId={candidateId}
        onScopeChange={({ scoped, candidates, resetSelection }) => {
          setScope((prev) => ({
            scoped,
            candidates,
            resetKey: resetSelection ? prev.resetKey + 1 : prev.resetKey,
          }));
        }}
      />
      {betweenNodes}
      <CandidateCompanyReplacementFields
        companyStatusField={companyStatusField}
        replacedByField={replacedByField}
        isPositionScoped={scope.scoped}
        scopedCandidates={scope.candidates}
        scopeResetKey={scope.resetKey}
      />
      {trailingNodes}
      {candidateId != null ? (
        <div className="col-span-full mt-1 rounded-lg border border-[var(--rc-line)] bg-[var(--rc-card)] p-3.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-[13px] font-semibold text-[var(--rc-heading)]">Replacement History</h3>
            <span className="text-[12px] text-[var(--rc-muted)]">
              {(replacementHistory ?? []).length} record(s)
            </span>
          </div>
          {!replacementHistory || replacementHistory.length === 0 ? (
            <p className="mt-2 text-[12.5px] text-[var(--rc-muted)]">No replacement history recorded yet.</p>
          ) : (
            <div className="mt-2.5 min-w-0 overflow-x-auto">
              <table className="data-grid min-w-full">
                <thead>
                  <tr>
                    <th>New Candidate</th>
                    <th>Replaced Candidate</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {replacementHistory.map((entry) => (
                    <tr key={entry.id}>
                      <td>
                        <Link href={`/records/candidates/${entry.replacementCandidateId}`} className="listing-id">
                          {candidateLabel(
                            entry.replacementCandidateCode,
                            entry.replacementCandidateName,
                            entry.replacementCandidateId,
                          )}
                        </Link>
                      </td>
                      <td>
                        <Link href={`/records/candidates/${entry.replacedCandidateId}`} className="listing-id">
                          {candidateLabel(
                            entry.replacedCandidateCode,
                            entry.replacedCandidateName,
                            entry.replacedCandidateId,
                          )}
                        </Link>
                      </td>
                      <td className="whitespace-nowrap font-mono text-[12px]">{formatDate(entry.timestamp)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}
    </>
  );
}
