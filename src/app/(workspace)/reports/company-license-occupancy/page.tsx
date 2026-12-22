import Link from "next/link";
import { Fragment } from "react";
import { FileValue } from "@/components/media/file-value";
import { ListingShell, StatusPill } from "@/components/records/listing-frame";
import { CompanyLicenseOccupancyToolbar } from "@/components/reports/company-license-occupancy-toolbar";
import { canAccessCompanyLicenseOccupancyReport } from "@/lib/company-license-occupancy";
import { loadCompanyLicenseOccupancyReport } from "@/server/company-license-occupancy";
import { requireUser } from "@/server/current-user";

export const dynamic = "force-dynamic";

function formatDateTime(iso: string): string {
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

export default async function CompanyLicenseOccupancyReportPage({
  searchParams,
}: {
  searchParams: Promise<{ company?: string; status?: string; q?: string }>;
}) {
  const user = await requireUser();
  if (!canAccessCompanyLicenseOccupancyReport(user)) {
    return (
      <section className="rounded-lg border border-border bg-card p-6">
        <h1 className="text-2xl font-semibold">Company License Occupancy Report</h1>
        <p className="mt-2 text-sm text-muted">You do not have access to this report.</p>
      </section>
    );
  }

  const query = await searchParams;
  const data = await loadCompanyLicenseOccupancyReport(user, {
    company: query.company,
    status: query.status,
    q: query.q,
  });

  return (
    <ListingShell
      title="Company License Occupancy Report"
      description="Inspect each company's licenses, position quotas, and the candidates currently occupying each license."
      count={
        data.hasSelection
          ? `${data.summary.companyCount} ${data.summary.companyCount === 1 ? "company" : "companies"} · ${data.summary.licenseCount} licenses · Quota: ${data.summary.totalQuota} · Occupied: ${data.summary.occupiedCount} · Remaining: ${data.summary.remainingCount}`
          : "Select a company to inspect license occupancy."
      }
      toolbar={
        <CompanyLicenseOccupancyToolbar
          scopedCompany={data.scopedCompany}
          companyOptions={data.companyOptions}
          selectedCompanyId={data.selectedCompanyId}
          selectedStatus={data.selectedStatus}
          q={data.q}
        />
      }
      footer={null}
    >
      {!data.hasSelection ? (
        <div className="p-6 text-center text-sm text-muted">
          Select a company above to load its licenses, quotas, and occupying candidates.
        </div>
      ) : data.companies.length === 0 ? (
        <div className="p-6 text-center text-sm text-muted">
          No matching company licenses or occupied positions found.
        </div>
      ) : (
        <div className="space-y-5 p-4">
          {data.companies.map((company) => (
            <section key={company.id} className="record-card">
              <div className="record-card-body space-y-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="record-section-title">
                    <Link href={`/records/companiers/${company.id}`} className="listing-id">
                      {company.code ? `(${company.code}) ` : ""}
                      {company.name}
                    </Link>
                  </h2>
                  <p className="text-[12.5px] text-muted tabular-nums">
                    Licenses: {company.licenseCount} · Total Quota: {company.totalQuota} · Occupied:{" "}
                    {company.occupiedCount} · Remaining: {company.remainingCount}
                  </p>
                </div>

                <div className="overflow-x-auto rounded-lg border border-border bg-card">
                  <table className="listing-table">
                    <thead>
                      <tr>
                        <th>License No</th>
                        <th>A.M.E</th>
                        <th>Status</th>
                        <th>Start / Expire</th>
                        <th>Quota / Occupied / Remaining</th>
                        <th>File</th>
                      </tr>
                    </thead>
                    <tbody>
                      {company.licenses.map((license) => (
                        <Fragment key={license.id}>
                          <tr>
                            <td>
                              <Link href={`/records/licenses/${license.id}`} className="listing-id font-mono">
                                {license.licenseNo}
                              </Link>
                            </td>
                            <td className="font-mono text-[12.5px]">{license.ame || "—"}</td>
                            <td>
                              <StatusPill value={license.status} />
                            </td>
                            <td className="whitespace-nowrap text-[12.5px] text-muted">
                              <div>Start: {license.startDate || "—"}</div>
                              <div>Expire: {license.expireDate || "—"}</div>
                            </td>
                            <td className="whitespace-nowrap text-[12.5px] tabular-nums">
                              {license.totalQuota} / {license.occupiedCount} / {license.remainingCount}
                            </td>
                            <td>
                              {license.licenseFilePath ? (
                                <FileValue
                                  value={license.licenseFilePath}
                                  className="h-10 w-10 rounded-md object-cover"
                                />
                              ) : (
                                <span className="text-[12.5px] text-muted">—</span>
                              )}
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
                                        <h3 className="text-[13.5px] font-semibold text-[var(--rc-heading)]">
                                          {pos.title}
                                        </h3>
                                        <div className="flex flex-wrap items-center gap-2 text-[12px] font-medium tabular-nums">
                                          <span className="rounded-md bg-[var(--rc-soft)] px-2 py-0.5 text-[var(--rc-heading)]">
                                            Occupied: {pos.assignedCount} / {pos.quantity}
                                          </span>
                                          <span className="rounded-md bg-[var(--rc-soft)] px-2 py-0.5 text-[var(--rc-muted)]">
                                            Remaining: {pos.remainingCount}
                                          </span>
                                          {pos.replacementCount > 0 ? (
                                            <span className="rounded-md bg-[var(--rc-soft)] px-2 py-0.5 text-[var(--rc-muted)]">
                                              Replacements: {pos.replacementCount}
                                            </span>
                                          ) : null}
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

                                      {pos.replacements.length > 0 ? (
                                        <div className="mt-3 border-t border-[var(--rc-line)] pt-2.5">
                                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                                            <h4 className="text-[12px] font-semibold uppercase tracking-wide text-[var(--rc-muted)]">
                                              Replacement History
                                            </h4>
                                            <span className="text-[12px] text-[var(--rc-muted)]">
                                              Replaced {pos.replacementCount}{" "}
                                              {pos.replacementCount === 1 ? "time" : "times"}
                                            </span>
                                          </div>
                                          <div className="mt-2 min-w-0 overflow-x-auto">
                                            <table className="data-grid min-w-full">
                                              <thead>
                                                <tr>
                                                  <th>Replaced Candidate</th>
                                                  <th>Replaced By</th>
                                                  <th>Date</th>
                                                </tr>
                                              </thead>
                                              <tbody>
                                                {pos.replacements.map((entry) => (
                                                  <tr key={entry.id}>
                                                    <td>
                                                      <Link
                                                        href={`/records/candidates/${entry.replacedCandidateId}`}
                                                        className="listing-id"
                                                      >
                                                        {candidateLabel(
                                                          entry.replacedCandidateCode,
                                                          entry.replacedCandidateName,
                                                          entry.replacedCandidateId,
                                                        )}
                                                      </Link>
                                                    </td>
                                                    <td>
                                                      <Link
                                                        href={`/records/candidates/${entry.replacementCandidateId}`}
                                                        className="listing-id"
                                                      >
                                                        {candidateLabel(
                                                          entry.replacementCandidateCode,
                                                          entry.replacementCandidateName,
                                                          entry.replacementCandidateId,
                                                        )}
                                                      </Link>
                                                    </td>
                                                    <td className="whitespace-nowrap font-mono text-[12px]">
                                                      {formatDateTime(entry.timestamp)}
                                                    </td>
                                                  </tr>
                                                ))}
                                              </tbody>
                                            </table>
                                          </div>
                                        </div>
                                      ) : null}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </td>
                          </tr>
                        </Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          ))}
        </div>
      )}
    </ListingShell>
  );
}
