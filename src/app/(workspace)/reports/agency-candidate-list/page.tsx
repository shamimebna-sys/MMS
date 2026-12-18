import Link from "next/link";
import { AgencyCandidateListReport } from "@/components/reports/agency-candidate-list-report";
import {
  ALL_AGENCY_CANDIDATE_FIELD_KEYS,
  canAccessAgencyCandidateReport,
  isScopedAgencyUser,
  parseSelectedReportFields,
} from "@/lib/agency-candidate-report";
import { listReportAgencies, loadAgencyCandidateListReport } from "@/server/agency-candidate-report";
import { requireUser } from "@/server/current-user";

export const dynamic = "force-dynamic";

export default async function AgencyCandidateListPage({
  searchParams,
}: {
  searchParams: Promise<{ agencyId?: string; fields?: string; run?: string }>;
}) {
  const user = await requireUser();
  if (!canAccessAgencyCandidateReport(user)) {
    return (
      <section className="rounded-lg border border-border bg-card p-6">
        <h1 className="text-2xl font-semibold">Agency Candidate List</h1>
        <p className="mt-2 text-sm text-muted">You do not have access to this report.</p>
      </section>
    );
  }

  const query = await searchParams;
  const scopedAgency = isScopedAgencyUser(user);
  const agencies = await listReportAgencies(user);
  const parsedFields = parseSelectedReportFields(query.fields);
  const activeFields = parsedFields.length > 0 ? parsedFields : ALL_AGENCY_CANDIDATE_FIELD_KEYS;
  const shouldLoad = query.run === "1" && parsedFields.length > 0 && (scopedAgency || Boolean(query.agencyId));

  const report = shouldLoad
    ? await loadAgencyCandidateListReport(user, query.agencyId)
    : { agencyId: scopedAgency ? agencies[0]?.id ?? null : null, rows: [] };

  return (
    <section className="record-canvas space-y-5">
      <header className="record-header">
        <div className="min-w-0">
          <p className="record-kicker">Reports</p>
          <h1 className="record-title">Agency Candidate List</h1>
          <p className="record-lead">
            Select an agency and choose the fields to include in the candidate report.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/records/reports" className="listing-btn">
            All Reports
          </Link>
        </div>
      </header>

      <AgencyCandidateListReport
        agencies={agencies}
        isScopedAgency={scopedAgency}
        initialAgencyId={report.agencyId}
        initialFields={activeFields}
        hasLoaded={shouldLoad && report.agencyId != null}
        rows={report.rows}
      />
    </section>
  );
}
