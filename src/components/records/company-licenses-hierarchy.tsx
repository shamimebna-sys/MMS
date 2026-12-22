import Link from "next/link";
import { Eye, Pencil, Plus } from "lucide-react";
import { Fragment } from "react";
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
          <div className="overflow-x-auto rounded-lg border border-border bg-card">
            <table className="listing-table">
              <thead>
                <tr>
                  <th>License</th>
                  <th>A.M.E</th>
                  <th>Status</th>
                  <th>Period</th>
                  <th>File</th>
                  <th className="listing-actions-head">Actions</th>
                </tr>
              </thead>
              <tbody>
                {licenses.map((license) => {
                  const totalQuota = license.positions.reduce((sum, pos) => sum + pos.quantity, 0);
                  const totalAssigned = license.positions.reduce((sum, pos) => sum + pos.assignedCount, 0);
                  return (
                    <Fragment key={license.id}>
                      <tr>
                        <td>
                          <Link href={`/records/licenses/${license.id}`} className="listing-id font-mono">
                            License {license.licenseNo}
                          </Link>
                          <p className="mt-1 text-[12px] text-muted tabular-nums">
                            Positions: {license.positions.length} · Quota: {totalQuota} · Assigned: {totalAssigned}
                          </p>
                        </td>
                        <td className="font-mono text-[12.5px]">{license.ame || "—"}</td>
                        <td>
                          <StatusPill value={license.status} />
                        </td>
                        <td className="whitespace-nowrap text-[12.5px] text-muted">
                          <div>Start: {license.startDate || "—"}</div>
                          <div>Expire: {license.expireDate || "—"}</div>
                        </td>
                        <td>
                          {license.licenseFilePath ? (
                            <FileValue value={license.licenseFilePath} className="h-10 w-10 rounded-md object-cover" />
                          ) : (
                            <span className="text-[12.5px] text-muted">—</span>
                          )}
                        </td>
                        <td className="listing-actions-cell">
                          <div className="listing-row-actions">
                            <Link
                              href={`/records/licenses/${license.id}`}
                              aria-label={`View License ${license.licenseNo}`}
                              title="View License"
                              className="listing-icon-btn listing-icon-btn-view"
                            >
                              <Eye className="h-4 w-4" />
                            </Link>
                            {canEditLicense ? (
                              <Link
                                href={`${baseHref}?edit_license=${license.id}`}
                                scroll={false}
                                aria-label={`Edit License ${license.licenseNo}`}
                                title="Edit License"
                                className="listing-icon-btn listing-icon-btn-edit"
                              >
                                <Pencil className="h-4 w-4" />
                              </Link>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                      <tr>
                        <td colSpan={6} className="bg-[var(--rc-soft)]/35 p-3.5">
                          {license.positions.length === 0 ? (
                            <p className="text-sm text-muted">No positions assigned to this license.</p>
                          ) : (
                            <div className="space-y-3">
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
                                    <p className="mt-2 text-[12.5px] text-muted">
                                      No candidates assigned to this position yet.
                                    </p>
                                  ) : (
                                    <div className="mt-2.5 min-w-0 overflow-x-auto">
                                      <table className="data-grid min-w-full">
                                        <thead>
                                          <tr>
                                            <th>Candidate</th>
                                            <th>Passport No</th>
                                            <th>ARC NO.</th>
                                            <th>MP/Visa</th>
                                            <th>Flight Date</th>
                                            <th>Status</th>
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
                                              <td className="font-mono text-[12px]">{cand.passportNo || "—"}</td>
                                              <td className="font-mono text-[12px]">{cand.arcNo || "—"}</td>
                                              <td className="font-mono text-[12px]">{cand.visaMp || "—"}</td>
                                              <td className="whitespace-nowrap font-mono text-[12px]">
                                                {cand.flightDate || "—"}
                                              </td>
                                              <td>
                                                <StatusPill value={cand.status} />
                                              </td>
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
                        </td>
                      </tr>
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
