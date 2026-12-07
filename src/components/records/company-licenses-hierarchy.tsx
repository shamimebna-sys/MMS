import Link from "next/link";
import { Pencil, Plus } from "lucide-react";
import { FileValue } from "@/components/media/file-value";
import { StatusPill } from "@/components/records/listing-frame";
import type { CompanyLicensesPanelData } from "@/server/license-positions";

export function CompanyLicensesHierarchy({
  data,
  canAddLicense,
  canEditLicense,
  baseHref,
}: {
  data: CompanyLicensesPanelData;
  canAddLicense: boolean;
  canEditLicense: boolean;
  baseHref: string;
}) {
  const { company, licenses } = data;

  return (
    <section className="record-card">
      <div className="record-card-body space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="record-section-title">Licenses, Positions &amp; Assigned Candidates</h2>
            <p className="record-section-copy">
              {company.entityType} · {licenses.length} license(s) under {company.name}.
            </p>
          </div>
          {canAddLicense ? (
            <Link href={`${baseHref}?add_license=1`} scroll={false} className="listing-cta">
              <Plus className="h-4 w-4" />
              Add License
            </Link>
          ) : null}
        </div>

        {licenses.length === 0 ? (
          <p className="text-sm text-muted">No licenses are stored for this company yet.</p>
        ) : (
          <div className="space-y-5">
            {licenses.map((license) => (
              <div key={license.id} className="record-section space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/records/licenses/${license.id}`} className="listing-id font-mono text-[14px]">
                        License {license.licenseNo}
                      </Link>
                      <StatusPill value={license.status} />
                    </div>
                    <p className="text-[12.5px] text-muted">
                      Start: {license.startDate || "—"} · Expire: {license.expireDate || "—"}
                    </p>
                    {license.licenseFilePath ? (
                      <div className="pt-0.5 text-[12.5px]">
                        <FileValue value={license.licenseFilePath} className="h-10 w-10 rounded-md object-cover" />
                      </div>
                    ) : null}
                  </div>
                  {canEditLicense ? (
                    <Link href={`${baseHref}?edit_license=${license.id}`} scroll={false} className="listing-btn">
                      <Pencil className="h-3.5 w-3.5" />
                      Edit License
                    </Link>
                  ) : null}
                </div>

                {license.positions.length === 0 ? (
                  <p className="text-sm text-muted">No positions assigned to this license.</p>
                ) : (
                  <div className="space-y-4">
                    {license.positions.map((pos) => (
                      <div
                        key={pos.positionId}
                        className="rounded-lg border border-[var(--rc-line)] bg-[var(--rc-card)] p-3.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-[13.5px] font-semibold text-[var(--rc-heading)]">{pos.title}</h3>
                          <div className="flex flex-wrap items-center gap-2 text-[12px] font-medium tabular-nums">
                            <span className="rounded-md bg-[var(--rc-soft)] px-2 py-0.5 text-[var(--rc-heading)]">
                              Assigned: {pos.assignedCount} / {pos.quantity}
                            </span>
                            <span className="rounded-md bg-[var(--rc-soft)] px-2 py-0.5 text-[var(--rc-muted)]">
                              Remaining: {pos.remainingCount}
                            </span>
                          </div>
                        </div>

                        {pos.candidates.length === 0 ? (
                          <p className="mt-2 text-[12.5px] text-muted">No candidates assigned to this position yet.</p>
                        ) : (
                          <div className="mt-2.5 min-w-0 overflow-x-auto">
                            <table className="data-grid min-w-full">
                              <thead>
                                <tr>
                                  <th>Candidate</th>
                                  <th>Code</th>
                                  <th>Passport No</th>
                                  <th>Status</th>
                                  <th>Agent</th>
                                  <th>Mobile</th>
                                </tr>
                              </thead>
                              <tbody>
                                {pos.candidates.map((cand) => (
                                  <tr key={cand.id}>
                                    <td>
                                      <Link href={`/records/candidates/${cand.id}`} className="listing-id">
                                        {cand.name}
                                      </Link>
                                    </td>
                                    <td className="font-mono text-[12px]">{cand.code || "—"}</td>
                                    <td className="font-mono text-[12px]">{cand.passportNo || "—"}</td>
                                    <td>
                                      <StatusPill value={cand.status} />
                                    </td>
                                    <td>{cand.agentName || "—"}</td>
                                    <td>{cand.mobile || "—"}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
